"""Negative probes derived from the actual reviewed standalone packs."""
import argparse
import hashlib
import os
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch
import verify_pack as p


class KnownPackTests(unittest.TestCase):
    def parse_bad(self, blob):
        with self.assertRaises(ValueError): p.parse_pack(bytes(blob))

    def change(self, offset, fmt, value):
        data=bytearray(RAW)
        struct.pack_into(fmt,data,offset,value)
        return data

    def test_two_raw_and_two_official_members(self):
        known=p.verify_known(RAW)
        self.assertEqual(len(known),109)
        self.assertEqual(p.verify_known(OTHER),known)
        self.assertNotEqual(RAW,OTHER)
        self.assertEqual(p.verify_known(CANON),known)
        self.assertEqual(p.verify_known(CANON_OTHER),known)
        self.assertEqual(CANON,CANON_OTHER)

    def test_wrong_header_and_flags(self):
        for offset,value in [(0,0),(4,3),(8,5),(12,7),(16,1),(20,0),(20,3),(20,6),(20,0x80000002)]:
            with self.subTest(offset=offset,value=value): self.parse_bad(self.change(offset,"<I",value))
        for offset,value in [(24,96),(24,128),(32,0),(32,len(RAW)),(32,DIRECTORY+1),(32,2**63)]:
            with self.subTest(offset=offset,value=value): self.parse_bad(self.change(offset,"<Q",value))
        self.parse_bad(self.change(48,"<I",1))

    def test_embedded_trailing_truncated_and_bounds(self):
        for blob in [b"MZ"+RAW,RAW+b"overlay",RAW[:-1],RAW[:111],RAW[:DIRECTORY+3], b"x"*(p.MAX_PACK+1), RAW+b"\0"*8]:
            self.parse_bad(blob)
        for count in [0,108,110,0xffffffff]: self.parse_bad(self.change(DIRECTORY,"<I",count))
        for length in [0,3,5,204,0xffffffff]: self.parse_bad(self.change(DIRECTORY+4,"<I",length))

    def test_bad_paths_and_directory_order(self):
        first,second=ENTRIES[:2]
        for prefix in [b"/",b"\\",b":",b"\xff",b"\0",b" "]:
            blob=bytearray(RAW);blob[first[2]]=prefix[0];self.parse_bad(blob)
        blob=bytearray(RAW);blob[first[2]:first[2]+3]=b"../";self.parse_bad(blob)
        blob=bytearray(RAW);blob[first[2]:first[2]+4]=b"CON/";self.parse_bad(blob)
        blob=RAW[:first[1]]+RAW[second[1]:second[4]]+RAW[first[1]:first[4]]+RAW[second[4]:]
        self.parse_bad(blob)
        # A duplicate or case-colliding member path cannot enter the exact known set.
        for i,a in enumerate(ENTRIES):
            match=next((b for b in ENTRIES[i+1:] if len(a[0])==len(b[0]) and a[3]==b[3]),None)
            if match:
                blob=bytearray(RAW);blob[match[2]:match[2]+len(a[0])]=a[0].encode();self.parse_bad(blob);break
        else: self.fail("Expected same-length actual paths")

    def test_bad_offsets_flags_and_padding(self):
        first=ENTRIES[0];meta=first[4]-36
        for offset in [1,2**63,DIRECTORY-p.BASE]: self.parse_bad(self.change(meta,"<Q",offset))
        for size in [0,p.MAX_MEMBER+1,2**63]: self.parse_bad(self.change(meta+8,"<Q",size))
        for flags in [1,2,4,0xffffffff]: self.parse_bad(self.change(meta+32,"<I",flags))
        first_physical=min(ENTRIES,key=lambda e:e[5]); second_physical=sorted(ENTRIES,key=lambda e:e[5])[1]
        self.parse_bad(self.change(second_physical[4]-36,"<Q",first_physical[5]))
        pad=p.BASE+first_physical[5]+first_physical[6];self.assertLess(pad,p.BASE+second_physical[5]);self.parse_bad(self.change(pad,"<B",1))

    def test_md5_and_exact_sha256_binding(self):
        entry=ENTRIES[0];start=p.BASE+entry[5];size=entry[6]
        blob=bytearray(RAW);blob[start]^=1;self.parse_bad(blob)
        blob[entry[4]-20:entry[4]-4]=hashlib.md5(blob[start:start+size],usedforsecurity=False).digest()
        self.assertNotEqual(p.parse_pack(bytes(blob)),p.parse_pack(RAW))
        with self.assertRaisesRegex(ValueError,"known exact"): p.verify_known(bytes(blob))
        with patch.object(p,"read_regular",return_value=b"{}"):
            with self.assertRaisesRegex(ValueError,"manifest was changed"): p.verify_known(RAW)

    def test_refuse_symlink_fifo_nonregular_and_oversize(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);real=root/"valid";real.write_bytes(RAW)
            self.assertEqual(p.read_regular(real,p.MAX_PACK),RAW)
            linked=root/"link"; linked.symlink_to(real)
            with self.assertRaises(OSError): p.read_regular(linked,p.MAX_PACK)
            fifo=root/"fifo";os.mkfifo(fifo)
            with self.assertRaises(ValueError): p.read_regular(fifo,p.MAX_PACK)
            with self.assertRaises(ValueError): p.read_regular(root,p.MAX_PACK)
            with self.assertRaises(ValueError): p.read_regular(real,20)


def entries(raw):
    directory=struct.unpack_from("<Q",raw,32)[0];count,=struct.unpack_from("<I",raw,directory);pos=directory+4;out=[]
    for _ in range(count):
        start=pos;length,=struct.unpack_from("<I",raw,pos);pos+=4;name=raw[pos:pos+length].rstrip(b"\0").decode("ascii");path_pos=pos;pos+=length;rel,size=struct.unpack_from("<QQ",raw,pos);pos+=36;out.append((name,start,path_pos,length,pos,rel,size))
    return directory,out


if __name__=="__main__":
    cli=argparse.ArgumentParser();cli.add_argument("evidence",type=Path);args=cli.parse_args();e=args.evidence
    RAW=(e/"raw0.pck").read_bytes();OTHER=(e/"raw1.pck").read_bytes();CANON=(e/"result/canonical-a.pck").read_bytes();CANON_OTHER=(e/"result/canonical-b.pck").read_bytes();DIRECTORY,ENTRIES=entries(RAW)
    unittest.main(argv=[__file__],verbosity=2)
