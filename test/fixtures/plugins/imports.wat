;; Hostile test plugin: asks the host for a function (plugins get no imports).
(module
  (import "env" "open" (func $open (param i32) (result i32)))
  (memory (export "memory") 1 1)
  (func (export "alloc") (param i32) (result i32) (i32.const 16))
  (func (export "run") (param i32 i32) (result i32) (call $open (i32.const 0)))
  (func (export "out_ptr") (result i32) (i32.const 0))
  (func (export "out_len") (result i32) (i32.const 0)))
