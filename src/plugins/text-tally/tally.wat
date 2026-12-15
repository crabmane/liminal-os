;; Text Tally: counts the lines, words and bytes of the text the host passes in.
;; LIMINAL OS plugin ABI 1 (docs/PLUGIN_SDK.md): no imports; exports memory (with a maximum),
;; alloc(len) -> ptr (0 when it cannot), run(ptr, len) -> 0 on success,
;; out_ptr() and out_len() for the UTF-8 result.
(module
  (memory (export "memory") 2 16)
  ;; "lines " at 512, ", words " at 518, ", bytes " at 526; digits are built at 600..619
  (data (i32.const 512) "lines , words , bytes ")
  (global $out (mut i32) (i32.const 0))

  ;; The input goes at 1024; grow the memory if it does not fit (never past the maximum).
  (func (export "alloc") (param $len i32) (result i32)
    (local $need i32)
    (local.set $need (i32.shr_u (i32.add (i32.add (local.get $len) (i32.const 1024)) (i32.const 65535)) (i32.const 16)))
    (if (i32.gt_u (local.get $need) (memory.size))
      (then (if (i32.eq (memory.grow (i32.sub (local.get $need) (memory.size))) (i32.const -1))
        (then (return (i32.const 0))))))
    (i32.const 1024))

  (func $byte (param $b i32)
    (i32.store8 (global.get $out) (local.get $b))
    (global.set $out (i32.add (global.get $out) (i32.const 1))))

  (func $copy (param $src i32) (param $n i32)
    (block $done (loop $next
      (br_if $done (i32.eqz (local.get $n)))
      (call $byte (i32.load8_u (local.get $src)))
      (local.set $src (i32.add (local.get $src) (i32.const 1)))
      (local.set $n (i32.sub (local.get $n) (i32.const 1)))
      (br $next))))

  (func $num (param $v i32)
    (local $p i32)
    (local.set $p (i32.const 620))
    (loop $digit
      (local.set $p (i32.sub (local.get $p) (i32.const 1)))
      (i32.store8 (local.get $p) (i32.add (i32.const 48) (i32.rem_u (local.get $v) (i32.const 10))))
      (local.set $v (i32.div_u (local.get $v) (i32.const 10)))
      (br_if $digit (local.get $v)))
    (call $copy (local.get $p) (i32.sub (i32.const 620) (local.get $p))))

  (func (export "run") (param $ptr i32) (param $len i32) (result i32)
    (local $i i32) (local $c i32) (local $lines i32) (local $words i32) (local $inword i32)
    (global.set $out (i32.const 0))
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $i) (local.get $len)))
      (local.set $c (i32.load8_u (i32.add (local.get $ptr) (local.get $i))))
      (if (i32.eq (local.get $c) (i32.const 10))
        (then (local.set $lines (i32.add (local.get $lines) (i32.const 1)))))
      (if (i32.or (i32.or (i32.eq (local.get $c) (i32.const 32)) (i32.eq (local.get $c) (i32.const 9)))
                  (i32.or (i32.eq (local.get $c) (i32.const 10)) (i32.eq (local.get $c) (i32.const 13))))
        (then (local.set $inword (i32.const 0)))
        (else (if (i32.eqz (local.get $inword))
          (then (local.set $words (i32.add (local.get $words) (i32.const 1)))
                (local.set $inword (i32.const 1))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $next)))
    ;; a last line without a newline still counts
    (if (i32.gt_u (local.get $len) (i32.const 0))
      (then (if (i32.ne (i32.load8_u (i32.add (local.get $ptr) (i32.sub (local.get $len) (i32.const 1)))) (i32.const 10))
        (then (local.set $lines (i32.add (local.get $lines) (i32.const 1)))))))
    (call $copy (i32.const 512) (i32.const 6)) (call $num (local.get $lines))
    (call $copy (i32.const 518) (i32.const 8)) (call $num (local.get $words))
    (call $copy (i32.const 526) (i32.const 8)) (call $num (local.get $len))
    (i32.const 0))

  (func (export "out_ptr") (result i32) (i32.const 0))
  (func (export "out_len") (result i32) (global.get $out)))
