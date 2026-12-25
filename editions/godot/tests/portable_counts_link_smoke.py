"""Actual Godot 2D/3D TCP reads; synthetic local wire and optional actual native source."""
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import queue
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time

PROJECT=Path(__file__).resolve().parents[1]
REPO=PROJECT.parents[1]
THREE_D=PROJECT.parent/"godot-3d"
spec=importlib.util.spec_from_file_location("portable_counts_fixtures",REPO/"test/portable-counts-fixtures.py")
fixture=importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)
assert (PROJECT/"src/portable_counts_link.gd").read_bytes()==(THREE_D/"portable_counts_link.gd").read_bytes()

def packet(body,extra=b"",status=b"HTTP/1.1 200 OK",length=None):
    body=body.encode("ascii") if isinstance(body,str) else body
    n=str(len(body)).encode() if length is None else length
    return status+b"\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: "+n+b"\r\nConnection: close\r\nCache-Control: no-store, private, max-age=0\r\n"+extra+b"\r\n"+body

class LocalFixture:
    def __init__(self,mode,response):
        self.mode,self.response,self.received,self.error=mode,response,0,None
        self.sock=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
        self.sock.bind(("127.0.0.1",0))
        self.sock.listen(1)
        self.sock.settimeout(35)
        port=self.sock.getsockname()[1]
        token=base64.urlsafe_b64encode(secrets.token_bytes(32)).decode().rstrip("=")
        path="/private-workforce/"+token
        self.url=f"http://127.0.0.1:{port}{path}"
        self.expected=f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAccept: application/json\r\nConnection: close\r\n\r\n".encode("ascii")
        self.thread=threading.Thread(target=self.serve,daemon=True);self.thread.start()
    def serve(self):
        try:
            peer,addr=self.sock.accept()
            with peer:
                peer.settimeout(3.5)
                wire=b""
                while len(wire)<4096 and not wire.endswith(b"\r\n\r\n"):
                    part=peer.recv(4096-len(wire))
                    if not part:break
                    wire+=part
                assert addr[0]=="127.0.0.1" and wire==self.expected
                self.received+=1
                self.sock.close() # consume before reply
                if self.mode=="stall":
                    peer.sendall(self.response)
                    time.sleep(3.3)
                elif self.mode in ("cancel","manual-cancel"):
                    assert peer.recv(1)==b""
                elif self.mode=="extra":
                    peer.sendall(self.response);time.sleep(.08);peer.sendall(b"x")
                else:
                    for part in (self.response[:15],self.response[15:]):
                        peer.sendall(part);time.sleep(.015)
                try:peer.shutdown(socket.SHUT_WR)
                except OSError:pass
        except (BrokenPipeError,ConnectionResetError) as exc:
            if self.mode not in ("stall","cancel","manual-cancel","oversize"):self.error=type(exc).__name__
        except Exception as exc:self.error=type(exc).__name__
        finally:self.sock.close()
    def check(self):
        self.thread.join(6)
        assert not self.thread.is_alive() and self.received==1 and self.error is None,(self.mode,self.received,self.error)

SCRIPT="""extends SceneTree
const Link=preload("res://LINK_PATH")
var failures:=PackedStringArray()
func _initialize(): _run.call_deferred()
func need(ok:bool,message:String):
	if not ok: failures.append(message)
func key(code:Key,ctrl:=false):
	for down in [true,false]:
		var e:=InputEventKey.new()
		e.keycode=code
		e.physical_keycode=code
		e.ctrl_pressed=ctrl
		e.pressed=down
		root.push_input(e,true)
func find_button(host:Node,caption:String)->Button:
	for c:Node in host.get_children():
		if c is Button and c.text==caption:return c
		var nested:=find_button(c,caption)
		if nested!=null:return nested
	return null
func open_2d(scene:Node)->Control:
	key(KEY_F6)
	var door:=find_button(scene.features,"AFTERHOURS operations floor")
	need(door!=null,"Old AFTERHOURS route missing.")
	door.grab_focus()
	key(KEY_ENTER)
	var manual:=find_button(scene.features,"Review portable operations / workforce")
	manual.grab_focus()
	key(KEY_ENTER)
	var local:=find_button(scene.features,"Read approved local workforce URL")
	local.grab_focus()
	key(KEY_ENTER)
	return scene.portable_counts_link
func open_3d(scene:Node)->Control:
	scene._open_directory()
	scene.operations_entry.grab_focus()
	key(KEY_ENTER)
	need(scene.operations_panel.is_open(),"Old Operations route missing.")
	scene.operations_panel._link_entry.grab_focus()
	key(KEY_ENTER)
	return scene.operations_panel._link
func _run():
	root.size=Vector2i(960,600)
	var args:=OS.get_cmdline_user_args()
	var inputs:Array=JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	var scene:Node=load("res://SCENE_PATH").instantiate()
	root.add_child(scene)
	await process_frame
	var before:Dictionary={}
	var old_bytes:=PackedByteArray()
	var old_exists:=false
	if args[1]=="2d":
		before=scene.profile.state.duplicate(true)
		old_exists=FileAccess.file_exists(scene.profile.path)
		old_bytes=FileAccess.get_file_as_bytes(scene.profile.path) if old_exists else PackedByteArray()
	else:
		for path:String in [scene.NOTE,"user://"+scene.city.SAVE]:
			before[path]=FileAccess.get_file_as_bytes(path) if FileAccess.file_exists(path) else null
	var link:Control
	if args[1]=="2d": link=open_2d(scene)
	else: link=open_3d(scene)
	await process_frame
	need(link.is_visible_in_tree() and link.source.has_focus(),"Local read entry absent.")
	for bad:String in ["http://localhost:1/private-workforce/"+"A".repeat(43),"https://127.0.0.1:1/private-workforce/"+"A".repeat(43),"http://127.0.0.1:01/private-workforce/"+"A".repeat(43),"http://127.0.0.1:65536/private-workforce/"+"A".repeat(43),"http://127.0.0.1:1/private-workforce/"+"A".repeat(42)+"B",inputs[0].url+"/",inputs[0].url+"?x"]:
		need(Link.endpoint(bad).is_empty(),"Invalid capability accepted.")
	need(Link.endpoint(inputs[0].url).size()==2,"Actual canonical capability refused.")
	for size in [Vector2i(960,600),Vector2i(600,960)]:
		root.size=size
		for control:Control in [link.source,link.read_button,link.cancel_button,link.result,link.close_button]:
			control.grab_focus()
			await process_frame
			await process_frame
			var rect:Rect2=control.get_global_rect()
			var bounds:Rect2=scene.features.get_parent().get_global_rect() if args[1]=="2d" else root.get_visible_rect()
			need(rect.position.x>=bounds.position.x-1 and rect.end.x<=bounds.end.x+1 and rect.position.y>=bounds.position.y-1 and rect.end.y<=bounds.end.y+1,"Local review control clipped "+str(size))
	root.size=Vector2i(960,600)
	link.source.text="http://localhost:1/private-workforce/"+"A".repeat(43)
	link.read_button.grab_focus()
	key(KEY_ENTER)
	need(link._peer==null and link.source.text.is_empty() and link.status.text.contains("Only an exact"),"Invalid URL initiated read or retained.")
	for i in inputs.size():
		var row:Dictionary=inputs[i]
		var old:LineEdit=link.source
		link.source.grab_focus()
		link.source.text=row.url
		link.read_button.grab_focus()
		key(KEY_ENTER)
		need(old.text.is_empty() and old.get_parent()==null and link.source.text.is_empty(),"Token not scrubbed on read.")
		if row.mode in ["cancel","manual-cancel"]:
			await create_timer(.15).timeout
			if row.mode=="manual-cancel":
				link.cancel_button.grab_focus()
				key(KEY_ENTER)
				need(link._peer==null and link.result.text.is_empty() and link.source.text.is_empty(),"Manual cancel did not settle.")
				continue
			if args[1]=="2d": key(KEY_F6)
			else: key(KEY_ESCAPE)
			need(link._peer==null and link.result.text.is_empty(),"Navigation did not cancel/clear.")
			break
		var start:=Time.get_ticks_msec()
		while link._peer!=null and Time.get_ticks_msec()-start<3500: await process_frame
		need(link._peer==null and link._response.is_empty() and link._send.is_empty(),"Read did not settle/clear transport.")
		if row.valid:
			need(link.result.text.contains(row.digest) and link.result.text.contains("NOT live or authenticated") and not link.result.text.contains(row.url),"Valid local counts not displayed.")
			link.source.grab_focus()
			key(KEY_Z,true)
			need(link.source.text.is_empty() and link.result.text.is_empty() and not link.result.has_undo(),"Selectable stale counts or source undo remained.")
			if i==0:
				link.source.text=row.url
				link.read_button.grab_focus()
				key(KEY_ENTER)
				var replay_start:=Time.get_ticks_msec()
				while link._peer!=null and Time.get_ticks_msec()-replay_start<3500: await process_frame
				need(link._peer==null and link.result.text.is_empty() and link.status.text.contains("unavailable or refused"),"Consumed capability replay returned report.")
		else:
			need(link.result.text.is_empty() and link.status.text.contains("unavailable or refused"),"Malformed response accepted: "+row.mode)
	need(link.source.text.is_empty() and link.result.text.is_empty(),"Final secret or report retained.")
	if args[1]=="2d":
		need(scene.profile.state==before and FileAccess.file_exists(scene.profile.path)==old_exists and (not old_exists or FileAccess.get_file_as_bytes(scene.profile.path)==old_bytes),"Local read changed 2D profile.")
	else:
		for path:String in before:
			var after=FileAccess.get_file_as_bytes(path) if FileAccess.file_exists(path) else null
			need(after==before[path],"Local read changed 3D fixed records.")
	for failure:String in failures:printerr(failure)
	if failures.is_empty():print("GODOT_PORTABLE_COUNTS_LINK_OK:"+args[1])
	quit(0 if failures.is_empty() else 1)
"""
EDITIONS=(("2d",PROJECT,"src/portable_counts_link.gd","Main.tscn"),("3d",THREE_D,"portable_counts_link.gd","archive.tscn"))
def run_ui(base,env,edition,project,path,scene,rows,label):
    corpus=base/f"{edition}-{label}.json";corpus.write_text(json.dumps(rows))
    script=base/f"{edition}-{label}.gd";script.write_text(SCRIPT.replace("LINK_PATH",path).replace("SCENE_PATH",scene))
    out=subprocess.run([sys.argv[1],"--headless","--path",str(project),"--script",str(script),"--",str(corpus),edition],env=env,text=True,capture_output=True,timeout=45)
    assert out.returncode==0 and "GODOT_PORTABLE_COUNTS_LINK_OK:"+edition in out.stdout and "SCRIPT ERROR" not in out.stderr,out.stdout+out.stderr

with tempfile.TemporaryDirectory(prefix="liminal-workforce-wire-") as tmp:
    base=Path(tmp)
    data,config,cache=(base/name for name in ("data","config","cache"))
    for directory in (data,config,cache):directory.mkdir()
    env=dict(os.environ,XDG_DATA_HOME=str(data),XDG_CONFIG_HOME=str(config),XDG_CACHE_HOME=str(cache))
    first,_=fixture.operations_fixture(base/"fixture-profile",env)
    scoped,assigned=fixture.workforce_fixture(base/"workforce-fixture",env)
    for edition,project,path,scene in EDITIONS:
        cases=[
            ("valid",packet(scoped),True,scoped),("valid",packet(assigned),True,assigned),
            ("redirect",packet(scoped,status=b"HTTP/1.1 302 Found",extra=b"Location: http://127.0.0.1:1/\r\n"),False,None),
            ("duplicate",packet(scoped,extra=b"content-length: 1\r\n"),False,None),
            ("noncanonical",packet(scoped,length=b"0"+str(len(scoped)).encode()),False,None),
            ("proxy",packet(scoped,extra=b"Via: local\r\n"),False,None),
            ("operations",packet(first),False,None),("malformed",packet(scoped.replace('"roster":3','"roster":99')),False,None),
            ("oversize",packet(b"x"*1025),False,None),("extra",packet(scoped),False,None),
            ("stall",packet(scoped),False,None),("manual-cancel",b"",False,None),("cancel",b"",False,None),
        ]
        listeners=[LocalFixture(mode,response) for mode,response,valid,body in cases]
        rows=[{"url":listener.url,"mode":mode,"valid":valid,"digest":hashlib.sha256(body.encode()).hexdigest() if body else ""} for listener,(mode,response,valid,body) in zip(listeners,cases)]
        run_ui(base,env,edition,project,path,scene,rows,"synthetic")
        for listener in listeners:listener.check()
        print("GODOT_PORTABLE_COUNTS_LINK_OK:"+edition)
