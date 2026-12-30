//! Modules that keep nothing, against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, Fail, Res, Value};

/// A suite of plain functions: `answer` maps the original's export to the port's.
macro_rules! suite {
    ($name:ident, $file:literal, $cases:literal, $answer:expr) => {
        #[test] fn $name() {
            struct Pure;
            impl Subject for Pure {
                fn open(_: &Stage) -> Res<Self> { Ok(Self) }
                fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { let answer: fn(&str, &[Value]) -> Res<Value> = $answer; answer(op, a) }
            }
            assert_eq!(run::<Pure>(include_str!(concat!("../../../cases/", $file, ".json"))), $cases);
        }
    };
}
suite!(json_errors_read_as_recorded, "json-words", 2, |_, a| {
    let text = a[0].as_str().unwrap_or("");
    assert_eq!(js::json_error(text).is_none(), js::parse(text).is_some(), "{text}");
    js::json_error(text).map_or(Ok(Value::Null), |why| Err(Fail(why)))
});
