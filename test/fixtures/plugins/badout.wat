;; Hostile test plugin: claims an output that runs past the end of its memory.
(module
  (memory (export "memory") 1 1)
  (func (export "alloc") (param i32) (result i32) (i32.const 16))
  (func (export "run") (param i32 i32) (result i32) (i32.const 0))
  (func (export "out_ptr") (result i32) (i32.const 65000))
  (func (export "out_len") (result i32) (i32.const 4096)))
