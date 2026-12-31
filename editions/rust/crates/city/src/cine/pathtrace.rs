//! A bounded CPU reference path tracer for the original cinematic city meshes.
//! It is a still-photo renderer, not the interactive GPU renderer. No profile, network,
//! paid provider, imported asset or background task is accessed.
use super::{build::{fine_block, Fineness}, materials::Mat, shapes::{make_shapes, CORNER}};
use crate::{districts::CHUNK, generate::{block_of, building_by_id}, looks::theme, scene::STRIDE, DEFAULT_SEED};
use std::f32::consts::PI;

type V = [f32; 3];
fn add(a: V, b: V) -> V { std::array::from_fn(|i| a[i] + b[i]) }
fn sub(a: V, b: V) -> V { std::array::from_fn(|i| a[i] - b[i]) }
fn mul(a: V, b: V) -> V { std::array::from_fn(|i| a[i] * b[i]) }
fn scale(a: V, t: f32) -> V { a.map(|x| x * t) }
fn dot(a: V, b: V) -> f32 { a.iter().zip(b).map(|(a, b)| a * b).sum() }
fn cross(a: V, b: V) -> V { [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]] }
fn unit(a: V) -> V { scale(a, 1.0 / dot(a,a).sqrt().max(1e-9)) }
fn vec(a: &[f32]) -> V { [a[0],a[1],a[2]] }
fn mix(a: V,b: V,t: f32) -> V { add(scale(a,1.0-t),scale(b,t)) }
fn reflect(d: V,n: V) -> V { sub(d,scale(n,2.0*dot(d,n))) }

#[derive(Clone, Copy)] struct Ray { o: V, d: V }
impl Ray { fn at(self,t:f32)->V { add(self.o,scale(self.d,t)) } }
#[derive(Clone, Copy)] struct Surface { albedo:V, emit:V, mirror:f32, rough:f32 }
#[derive(Clone, Copy)] struct Tri { a:V,b:V,c:V,s:Surface }
#[derive(Clone, Copy)] struct Hit { t:f32,n:V,s:Surface }
impl Tri {
    fn centre(self)->V { scale(add(add(self.a,self.b),self.c),1.0/3.0) }
    fn hit(self,r:Ray,max:f32)->Option<Hit> {
        let e=sub(self.b,self.a); let f=sub(self.c,self.a);
        let p=cross(r.d,f); let det=dot(e,p);
        if det.abs()<1e-7 {return None}
        let q=sub(r.o,self.a); let u=dot(q,p)/det;
        if !(0.0..=1.0).contains(&u) {return None}
        let v=dot(r.d,cross(q,e))/det;
        if v<0.0 || u+v>1.0 {return None}
        let t=dot(f,cross(q,e))/det;
        if t<=0.002 || t>=max {return None}
        let mut n=unit(cross(e,f)); if dot(n,r.d)>0.0 {n=scale(n,-1.0)}
        Some(Hit{t,n,s:self.s})
    }
}
#[derive(Clone, Copy)] struct Bounds { lo:V,hi:V }
impl Bounds {
    fn of(t:&[Tri])->Self {
        let mut a=Self{lo:[f32::INFINITY;3],hi:[f32::NEG_INFINITY;3]};
        for t in t { for p in [t.a,t.b,t.c] {for i in 0..3 {a.lo[i]=a.lo[i].min(p[i]);a.hi[i]=a.hi[i].max(p[i]);}}}
        a
    }
    fn hits(self,r:Ray,max:f32)->bool {
        let (mut lo,mut hi)=(0.002f32,max);
        for i in 0..3 {
            if r.d[i].abs()<1e-8 { if r.o[i]<self.lo[i] || r.o[i]>self.hi[i] {return false} }
            else {let a=(self.lo[i]-r.o[i])/r.d[i];let b=(self.hi[i]-r.o[i])/r.d[i];lo=lo.max(a.min(b));hi=hi.min(a.max(b));if hi<lo{return false}}
        } true
    }
}
enum Tree { Leaf(Bounds,Vec<Tri>), Branch(Bounds,Box<Tree>,Box<Tree>) }
impl Tree {
    fn build(mut t:Vec<Tri>)->Self {
        let b=Bounds::of(&t);
        if t.len()<=8 {return Self::Leaf(b,t)}
        let span=sub(b.hi,b.lo); let axis=(0..3).max_by(|&i,&j|span[i].total_cmp(&span[j])).unwrap();
        t.sort_unstable_by(|a,b|a.centre()[axis].total_cmp(&b.centre()[axis]));
        let right=t.split_off(t.len()/2);
        Self::Branch(b,Box::new(Self::build(t)),Box::new(Self::build(right)))
    }
    fn hit(&self,r:Ray,max:f32)->Option<Hit> {
        match self {
            Self::Leaf(b,t) if b.hits(r,max) => {let mut best:Option<Hit>=None;for t in t {if let Some(h)=t.hit(r,best.map_or(max,|h|h.t)){best=Some(h)}}best},
            Self::Branch(b,l,h) if b.hits(r,max) => {let a=l.hit(r,max);h.hit(r,a.map_or(max,|h|h.t)).or(a)},
            _=>None
        }
    }
}
struct Rng(u64);
impl Rng {
    fn next(&mut self)->f32 {let mut x=self.0;x^=x<<13;x^=x>>7;x^=x<<17;self.0=x;((x>>40) as f32+0.5)/16777216.0}
    fn diffuse(&mut self,n:V)->V {
        let a=2.0*PI*self.next();let r=self.next().sqrt();
        let t=unit(cross(if n[1].abs()<0.9{[0.0,1.0,0.0]}else{[1.0,0.0,0.0]},n));
        unit(add(add(scale(t,a.cos()*r),scale(cross(n,t),a.sin()*r)),scale(n,(1.0-r*r).max(0.0).sqrt())))
    }
}
#[derive(Clone, Copy)] struct Light { at:V, color:V, reach:f32 }
struct Scene { tree:Tree, lights:Vec<Light>, eye:V, aim:V }
const MAX_TRIANGLES:usize=240_000;
fn scene()->Result<Scene,String> {
    let b=building_by_id(DEFAULT_SEED,None,"central.admin-tower").ok_or("Missing central tower")?;
    let (cx,cz)=(b.x.div_euclid(CHUNK),b.z.div_euclid(CHUNK));
    let block=block_of(DEFAULT_SEED,cx,cz,None);
    let how=Fineness{lit:&|_|None,full:true,theme:theme("noir").ok_or("Missing original noir theme")?,season:"summer",turf:0.0};
    let mut made=fine_block(&block,&how);
    let (sx,sz)=match b.rot{0=>(0,1),1=>(-1,0),2=>(0,-1),_=>(1,0)};
    // The actual adjacent block supplies the foreground street/plaza under the camera.
    let front=fine_block(&block_of(DEFAULT_SEED,cx+sx,cz+sz,None),&how);
    for (dst,src) in made.lists.iter_mut().zip(front.lists) {dst.extend(src);}
    made.lamps.extend(front.lamps);
    let shapes=make_shapes();let mut triangles=Vec::new();
    for (mesh, instances) in shapes.iter().zip(&made.lists) {
        for i in instances.chunks_exact(STRIDE) {
            let pos=vec(i);let size=vec(&i[3..]);let color=vec(&i[6..]);let (sin,cos)=i[9].sin_cos();
            for corners in mesh.chunks_exact(CORNER*3) {
                let first=&corners[..CORNER];
                // Omit alpha-masked foliage cards rather than treating them as solid planes.
                if first[6]>99.0 {continue}
                let transform=|v:&[f32]| {
                    let p=vec(v);let mut q=mul(p,size);
                    if v[6]< -1.5 {let bevel=0.05f32.min(0.16*size[0].min(size[1]).min(size[2]));let sign=|v:f32|if v>0.0{1.0}else if v<0.0{-1.0}else{0.0};q=sub(q,scale(mul(sub(p,[0.0,0.5,0.0]).map(sign),vec(&v[3..])),bevel));}
                    add(pos,[cos*q[0]+sin*q[2],q[1],-sin*q[0]+cos*q[2]])
                };
                let (a,b,c)=(transform(first),transform(&corners[CORNER..]),transform(&corners[2*CORNER..]));
                let normal=cross(sub(b,a),sub(c,a));if dot(normal,normal)<1e-12 {continue}
                let fixed=first[6]>=0.0;let mat=(if fixed{first[6]}else{i[13]}) as u8;
                let color=(if fixed{vec(&first[3..])}else{color}).map(|v|v.clamp(0.0,1.0).powf(2.2));
                let glow=mat==Mat::Lit as u8||mat==Mat::Screen as u8||i[10]==3.0;
                let (mirror,rough)=if mat==Mat::Glass as u8||mat==Mat::Chrome as u8{(0.7,0.10)}else if mat==Mat::Asphalt as u8||mat==Mat::Water as u8{(0.36,0.12)}else{(0.04,0.6)};
                if triangles.len()>=MAX_TRIANGLES {return Err("Path trace scene exceeds the triangle budget.".into())}
                triangles.push(Tri{a,b,c,s:Surface{albedo:color,emit:if glow{scale(color,3.5)}else{[0.0;3]},mirror,rough}});
            }
        }
    }
    if triangles.is_empty(){return Err("No original geometry to trace.".into())}
    let lights=made.lamps.iter().take(64).map(|l|Light{at:l.at.map(|v|v as f32),color:l.color.map(|v|v as f32),reach:l.reach as f32}).collect();
    // Fixed camera just outside the original tower's actual front door, looking up toward the facade.
    let (dx,dz)=match b.rot{0=>(0.0,1.0),1=>(-1.0,0.0),2=>(0.0,-1.0),_=>(1.0,0.0)};
    let eye=[b.door.0 as f32+dx*14.0-dz*6.0,3.0,b.door.1 as f32+dz*14.0+dx*6.0];
    let aim=[b.x as f32+b.w as f32*0.5, b.h as f32*0.22,b.z as f32+b.d as f32*0.5];
    Ok(Scene{tree:Tree::build(triangles),lights,eye,aim})
}
fn sky(d:V)->V {mix([0.014,0.018,0.026],[0.004,0.010,0.022],d[1].max(0.0))}
fn trace(scene:&Scene,mut r:Ray,rng:&mut Rng)->V {
    let mut beta=[1.0;3];let mut sum=[0.0;3];
    // Four surface interactions, including actual secondary rays and indirect light.
    for _ in 0..4 {
        let Some(h)=scene.tree.hit(r,500.0) else {sum=add(sum,mul(beta,sky(r.d)));break};
        let at=r.at(h.t);let origin=add(at,scale(h.n,0.004));
        sum=add(sum,mul(beta,h.s.emit));
        if !scene.lights.is_empty(){
            let k=(rng.next()*scene.lights.len() as f32) as usize;
            let l=scene.lights[k.min(scene.lights.len()-1)];
            let v=sub(l.at,origin);let d2=dot(v,v);let len=d2.sqrt();let d=unit(v);
            let cosine=dot(h.n,d).max(0.0);
            if len>0.25&&len<l.reach&&cosine>0.0&&scene.tree.hit(Ray{o:origin,d},len-0.18).is_none(){
                let power=cosine*(1.0-len/l.reach).powi(2)*scene.lights.len() as f32/(1.0+d2)*4.0;
                sum=add(sum,scale(mul(mul(beta,h.s.albedo),l.color),power*(1.0-h.s.mirror)));
            }
        }
        // Cosine-weighted diffuse paths and rough reflected paths. Separate stochastic choices;
        // neither is a screen-space reflection or an ambient occlusion overlay.
        let diffuse=rng.diffuse(h.n);
        let direction=if rng.next()<h.s.mirror{let d=unit(mix(reflect(r.d,h.n),diffuse,h.s.rough));if dot(d,h.n)>0.0{d}else{diffuse}}else{diffuse};
        beta=mul(beta,h.s.albedo);r=Ray{o:origin,d:direction};
    }
    sum
}
fn film(x:f32)->u8 {let x=x.max(0.0)*3.0;let a=(x*(2.51*x+0.03)/(x*(2.43*x+0.59)+0.14)).clamp(0.0,1.0);(a.powf(1.0/2.2)*255.0).round() as u8}
fn render(scene:&Scene,w:u32,h:u32,samples:u32)->Result<Vec<u8>,String>{
    if w==0||h==0||w>320||h>180||samples==0||samples>16{return Err("Path trace photo budget exceeded.".into())}
    let mut out=format!("P6\n{w} {h}\n255\n").into_bytes();
    let forward=unit(sub(scene.aim,scene.eye));let right=unit(cross(forward,[0.0,1.0,0.0]));let up=cross(right,forward);
    for y in 0..h {for x in 0..w {
        let mut rng=Rng((1+(y as u64*w as u64+x as u64)).wrapping_mul(0x9e3779b97f4a7c15));
        let mut c=[0.0;3];
        for _ in 0..samples{
            let u=(2.0*(x as f32+rng.next())/w as f32-1.0)*w as f32/h as f32*0.65;
            let v=(1.0-2.0*(y as f32+rng.next())/h as f32)*0.65;
            c=add(c,trace(scene,Ray{o:scene.eye,d:unit(add(add(forward,scale(right,u)),scale(up,v)))},&mut rng));
        }
        out.extend(scale(c,1.0/samples as f32).map(film));
    }}Ok(out)
}
/// PPM photo of the built-in city, with no access to the user's profile.
pub fn photo(full:bool)->Result<Vec<u8>,String>{let scene=scene()?;let (w,h,s)=if full{(320,180,16)}else{(160,90,8)};render(&scene,w,h,s)}

#[cfg(test)]
mod tests{
    use super::*;
    #[test] fn rays_intersect_nearest_and_respect_shadow_distance(){
        let s=Surface{albedo:[0.8;3],emit:[0.0;3],mirror:0.0,rough:1.0};
        let tri=|z|Tri{a:[-1.0,-1.0,z],b:[1.0,-1.0,z],c:[0.0,1.0,z],s};
        let tree=Tree::build((1..=12).rev().map(|z|tri(z as f32)).collect());
        let ray=Ray{o:[0.0;3],d:[0.0,0.0,1.0]};
        assert!((tree.hit(ray,100.0).unwrap().t-1.0).abs()<1e-5);
        assert!(tree.hit(ray,0.9).is_none());
        assert!(tree.hit(Ray{o:[2.0,0.0,0.0],d:ray.d},100.0).is_none());
    }
    #[test] fn reflected_path_collects_light_from_outside_the_primary_view(){
        let mirror=Surface{albedo:[0.5;3],emit:[0.0;3],mirror:1.0,rough:0.0};
        let emissive=Surface{albedo:[0.0;3],emit:[2.0,1.0,0.5],mirror:0.0,rough:1.0};
        let tri=|z,s|Tri{a:[-4.0,-4.0,z],b:[4.0,-4.0,z],c:[0.0,4.0,z],s};
        let scene=Scene{tree:Tree::build(vec![tri(1.0,mirror),tri(-1.0,emissive)]),lights:vec![],eye:[0.0;3],aim:[0.0,0.0,1.0]};
        let result=trace(&scene,Ray{o:scene.eye,d:scene.aim},&mut Rng(123));
        assert_eq!(result,[1.0,0.5,0.25]);
    }
    #[test] fn actual_city_photo_is_repeatable_and_bounded(){
        let sc=scene().unwrap();let a=render(&sc,24,14,2).unwrap();let b=render(&sc,24,14,2).unwrap();
        let head=b"P6\n24 14\n255\n";assert!(a.starts_with(head));assert_eq!(a.len(),head.len()+24*14*3);
        assert_eq!(a,b);assert!(a[head.len()..].windows(2).any(|p|p[0]!=p[1]));
        assert!(render(&sc,321,180,1).is_err());assert!(render(&sc,24,14,17).is_err());
    }
}
