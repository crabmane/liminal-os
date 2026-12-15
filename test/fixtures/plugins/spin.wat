;; Hostile test plugin: run never returns.
(module
  (memory (export "memory") 1 1)
  (func (export "alloc") (param i32) (result i32) (i32.const 16))
  (func (export "run") (param i32 i32) (result i32) (loop $l (br $l)) (i32.const 0))
  (func (export "out_ptr") (result i32) (i32.const 0))
  (func (export "out_len") (result i32) (i32.const 0)))
