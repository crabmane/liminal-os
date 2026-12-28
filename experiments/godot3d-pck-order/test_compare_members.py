"""Synthetic boundary tests plus explicit locally built actual standalone packs."""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

import compare_members as c
import verify_pack as p


def pack(members, order=None):
    data = bytearray(p.BASE)
    entries = {}
    for name in order or sorted(members):
        payload = members[name]
        entries[name] = (len(data) - p.BASE, len(payload), hashlib.md5(payload, usedforsecurity=False).digest(), 0)
        data.extend(payload)
        data.extend(b'\0' * (p.align(len(data), p.ALIGN) - len(data)))
    directory = len(data)
    struct.pack_into('<6I2Q', data, 0, *p.HEADER, p.BASE, directory)
    data.extend(struct.pack('<I',len(entries)))
    for name, entry in sorted(entries.items()):
        raw = name.encode('ascii'); length = p.align(len(raw),4)
        data.extend(struct.pack('<I', length) + raw.ljust(length,b'\0') + struct.pack('<QQ16sI',*entry))
    return bytes(data)


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.members = {f'resource/{i:03}.bin': f'{i:03}'.encode() for i in range(c.COUNT)}
        self.raw = pack(self.members)
        self.directory = struct.unpack_from('<Q',self.raw,32)[0]
        self.path_pos = self.directory+8
        self.meta = self.path_pos+struct.unpack_from('<I',self.raw,self.directory+4)[0]

    def compare(self, other):
        return c.compare(self.raw,c._digest(self.raw),other,c._digest(other))

    def bad(self, blob):
        with self.assertRaises(ValueError): self.compare(bytes(blob))

    def mutate(self, pos, fmt, value):
        blob=bytearray(self.raw); struct.pack_into(fmt,blob,pos,value);return blob

    def test_outcomes(self):
        code,result=self.compare(self.raw)
        self.assertEqual((code,result['outcome'],result['movedCommonMembers']),(0,'identical',0))
        reversed_pack=pack(self.members,list(reversed(sorted(self.members))))
        code,result=self.compare(reversed_pack)
        self.assertEqual((code,result['outcome'],result['movedCommonMembers']),(2,'member-equal-placement-differs',156))
        self.assertEqual(result['firstMemberSetSha256'],result['secondMemberSetSha256'])
        edited=self.members.copy(); edited['resource/000.bin']=b'zzz'
        code,result=self.compare(pack(edited))
        self.assertEqual((code,result['outcome'],result['changedCommonMembers']),(3,'member-different',1))
        self.assertNotEqual(result['firstMemberSetSha256'],result['secondMemberSetSha256'])
        edited['resource/new.bin']=edited.pop('resource/000.bin')
        code,result=self.compare(pack(edited))
        self.assertEqual((code,result['firstOnlyMembers'],result['secondOnlyMembers']),(3,1,1))

    def test_legacy_fixed_count_and_pin(self):
        known={name:data for name,data in list(self.members.items())[:109]}
        old=pack(known)
        self.assertEqual(p.parse_pack(old),known)
        with self.assertRaises(ValueError): p.parse_pack(self.raw)
        self.bad(old)
        with self.assertRaisesRegex(ValueError,'known exact'): p.verify_known(old)
        for count in (0,108,110,156,158,True,1.0,None):
            with self.assertRaises(ValueError): p._parse_pack(old,count)
        manifest=Path(p.__file__).with_name('known_members.json').read_bytes()
        self.assertEqual(c._digest(manifest),p.MANIFEST_SHA256)

    def test_header_count_size_and_eof(self):
        for pos,fmt,val in ((0,'<I',0),(4,'<I',3),(8,'<I',5),(12,'<I',7),(16,'<I',1),(20,'<I',3),(24,'<Q',96),(32,'<Q',0),(32,'<Q',self.directory+1),(32,'<Q',2**64-1),(48,'<I',1),(self.directory,'<I',0),(self.directory,'<I',156),(self.directory,'<I',158),(self.directory,'<I',2**32-1),(self.directory+4,'<I',5),(self.directory+4,'<I',204)):
            with self.subTest(pos=pos,val=val): self.bad(self.mutate(pos,fmt,val))
        for raw in (self.raw[:-1], self.raw[:111],self.raw[:self.directory+3],self.raw+b'\0',b'MZ'+self.raw,b'x'*(p.MAX_PACK+1)):
            self.bad(raw)

    def test_paths_offsets_flags_padding_and_md5(self):
        for prefix in (b'/',b'\\',b':',b'\xff',b'\0',b' ',b'../',b'CON/'):
            raw=bytearray(self.raw);raw[self.path_pos:self.path_pos+len(prefix)]=prefix; self.bad(raw)
        for name in ('resource/000.bin','RESOURCE/000.bin'):
            raw=bytearray(self.raw); second=self.meta+40
            raw[second:second+len(name)]=name.encode();self.bad(raw)
        for pos,fmt,val in ((self.meta,'<Q',1),(self.meta,'<Q',2**64-1),(self.meta+8,'<Q',0),(self.meta+8,'<Q',p.MAX_MEMBER+1),(self.meta+32,'<I',1),(self.meta+32,'<I',2),(self.meta+32,'<I',4),(p.BASE,'<B',255),(p.BASE+3,'<B',1)):
            self.bad(self.mutate(pos,fmt,val))
        second_meta=self.meta+40+struct.unpack_from('<I',self.raw,self.meta+36)[0]
        self.bad(self.mutate(second_meta,'<Q',0))

    def test_fixed_output_refusal_and_safe_paths(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder); first=root/'SECRET_PRIVATE_PATH';first.write_bytes(self.raw)
            second=root/'second';second.write_bytes(self.raw)
            symlink=root/'link';symlink.symlink_to(first)
            dirlink=root/'dirlink';dirlink.symlink_to(root,target_is_directory=True)
            fifo=root/'fifo';os.mkfifo(fifo)
            oversized=root/'large';oversized.write_bytes(b'x'*(p.MAX_PACK+1))
            digest=c._digest(self.raw)
            def cli(args):
                out=io.StringIO()
                with contextlib.redirect_stdout(out): code=c.main(args)
                self.assertNotIn('SECRET_PRIVATE_PATH',out.getvalue())
                return code,json.loads(out.getvalue())
            self.assertEqual(cli([str(first),digest,str(second),digest])[0],0)
            for bad in (symlink,dirlink/first.name,fifo,root,oversized,root/'missing',root/'..'/root.name/first.name):
                with self.subTest(bad=bad.name):
                    self.assertEqual(cli([str(bad),digest,str(second),digest]),(1,{'schema':c.SCHEMA,'outcome':'refused'}))
            for args in ([str(first),digest.upper(),str(second),digest],[str(first),'0'*64,str(second),digest],['SECRET_PRIVATE_PATH']):
                self.assertEqual(cli(args),(1,{'schema':c.SCHEMA,'outcome':'refused'}))
            real_read=os.read
            def changed_read(fd,n):
                result=real_read(fd,n)
                if result: os.utime(first,ns=(1,1))
                return result
            with patch.object(c.os,'read',side_effect=changed_read):
                self.assertEqual(cli([str(first),digest,str(second),digest]),(1,{'schema':c.SCHEMA,'outcome':'refused'}))

    def test_explicit_recomputed_md5(self):
        blob=bytearray(self.raw);blob[p.BASE]^=1
        self.bad(blob)
        blob[self.meta+16:self.meta+32]=hashlib.md5(blob[p.BASE:p.BASE+3],usedforsecurity=False).digest()
        code,result=self.compare(bytes(blob))
        self.assertEqual((code,result['changedCommonMembers']),(3,1))


if __name__=='__main__': unittest.main(verbosity=2)
