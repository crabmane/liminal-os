;; Hostile test plugin: tries to grow its memory far past its declared maximum (2 pages).
;; The engine refuses the growth (memory.grow gives -1); the plugin then reports failure 9.
(module
  (memory (export "memory") 1 2)
  (func (export "alloc") (param i32) (result i32) (i32.const 16))
  (func (export "run") (param i32 i32) (result i32)
    (if (result i32) (i32.eq (memory.grow (i32.const 4096)) (i32.const -1)) (then (i32.const 9)) (else (i32.const 0))))
  (func (export "out_ptr") (result i32) (i32.const 0))
  (func (export "out_len") (result i32) (i32.const 0)))
