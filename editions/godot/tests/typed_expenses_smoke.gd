extends SceneTree
## Run with -- --hr-smoke to use an isolated profile. Types expenses into the desktop's own page, works
## the sums out again by itself, and reads the reopened profile, the operations report and its saved
## file back. Never sends a request.
const Station = preload("res://Main.tscn")
const Profile = preload("res://src/profile.gd")
const Workbench = preload("res://src/workbench.gd")
const Afterhours = preload("res://src/afterhours.gd")
const TypedExpenses = preload("res://src/typed_expenses.gd")
const Exact = preload("res://src/exact_text.gd")
const ADD := "Add this expense"
const REPORT := "Measured operations report"
const UNAVAILABLE := "Actual expenses: unavailable. Check provider billing separately."
## Date, amount as typed, currency as typed, place in the two lists, note; then the row the page must show.
const TYPED := [
	["2026-02-28","12.50","usd",2,3,"February invoice","2026-02-28 · 12.50 USD · Claude · Anthropic API · Research · February invoice"],
	["2026-03-01","0.1","USD",3,0,"","2026-03-01 · 0.10 USD · GPT · OpenAI API · No department"],
	["2024-02-29"," 0.2 ","USD",3,2,"","2024-02-29 · 0.20 USD · GPT · OpenAI API · Engineering"],
	["2026-03-01","0007.0305","EUR",5,1,"Desk lamp · Lampe für nachts","2026-03-01 · 7.0305 EUR · something else · Operations · Desk lamp · Lampe für nachts"],
	["2026-03-01","9999999","JPY",1,4,"","2026-03-01 · 9999999 JPY · Ollama · local · Creative"]]

var said := PackedStringArray()
var finished := false

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--hr-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	var station := Station.instantiate()
	root.add_child(station)
	_check(station)
	# A script error ends the check early and says nothing by itself.
	_need(finished,"The check did not reach its end.")
	for problem in said: printerr(problem)
	print("GODOT_TYPED_EXPENSES_OK" if said.is_empty() else "GODOT_TYPED_EXPENSES_FAILED")
	quit(0 if said.is_empty() else 1)

func _need(what: bool, message: String) -> void:
	if not what: said.append(message)

func _button(station: Node, caption: String, told: String = "") -> Button:
	for item in station.features.get_children():
		if item is Button and item.text == caption and (told.is_empty() or item.accessibility_name == told): return item
	return null

func _press(station: Node, caption: String, told: String = "") -> void:
	var found := _button(station,caption,told)
	_need(found != null and not found.disabled,"Missing action %s %s" % [caption,told])
	if found != null and not found.disabled: found.pressed.emit()

func _lines(station: Node) -> PackedStringArray:
	var lines := PackedStringArray()
	for item in station.features.get_children():
		if item is Label: lines.append(item.text)
	return lines

func _field(station: Node, name: String) -> Control:
	for item in station.features.get_children():
		if (item is LineEdit or item is OptionButton) and item.accessibility_name == name: return item
	_need(false,"Missing field " + name)
	return LineEdit.new()

func _open(station: Node) -> void:
	station._afterhours_floor()
	_press(station,"Typed expenses")
	_need(station.title.text == "AFTERHOURS · Typed Expenses","The page did not open: " + station.title.text)

func _type(station: Node, date: String, amount: String, currency: String, source: int, department: int, note: String) -> void:
	for pair: Array in [["Date, as year-month-day",date],["Amount, such as 12.50",amount],["Currency, three letters",currency],["Note, if you want one",note]]:
		_field(station,pair[0]).text = pair[1]
	_field(station,"What it was for").select(source)
	_field(station,"Department").select(department)
	_press(station,ADD)

func _check(station: Node) -> void:
	var profile: RefCounted = station.profile
	var expenses: RefCounted = station.afterhours.expenses
	var usage: RefCounted = station.core.usage

	# Before anything is typed: no section, no word of it in the report, today and dollars proposed.
	_need(profile.save() == OK and not "expenses" in JSON.parse_string(FileAccess.get_file_as_string(profile.path)),"An unused list was saved")
	var bare: Dictionary = station.afterhours.operations_report(usage)
	_need(not bare.has("typed_expenses") and bare.expenses.begins_with("unavailable"),"The report of a profile without expenses changed")
	_open(station)
	_need(_field(station,"Date, as year-month-day").text == Time.get_date_string_from_system() and _field(station,"Currency, three letters").text == "USD","Other first values")
	_need("Nothing yet." in _lines(station),"An empty list says something else")

	# What is refused stays on the page as it was typed, and nothing is saved.
	var before := FileAccess.get_file_as_string(profile.path)
	var tomorrow := Time.get_date_string_from_unix_time(int(Time.get_unix_time_from_datetime_string(Time.get_date_string_from_system())) + 86400)
	for wrong: Array in [["2026-02-29","1","USD","","date"],["2025-2-1","1","USD","","date"],["1999-12-31","1","USD","","date"],[tomorrow,"1","USD","","not come yet"],
			["2026-01-01","","USD","","amount"],["2026-01-01","0","USD","","amount"],["2026-01-01","0.0000","USD","","amount"],["2026-01-01","-1","USD","","amount"],
			["2026-01-01","12,50","USD","","amount"],["2026-01-01","1e3","USD","","amount"],["2026-01-01","1.23456","USD","","amount"],["2026-01-01","12345678","USD","","amount"],
			["2026-01-01",".5","USD","","amount"],["2026-01-01","5.","USD","","amount"],["2026-01-01","١٢","USD","","amount"],["2026-01-01","$5","USD","","amount"],
			["2026-01-01","1","US","","currency"],["2026-01-01","1","U5D","","currency"],["2026-01-01","1","€","","currency"],
			["2026-01-01","1","USD","hid\u200bden","note"]]:
		_type(station,wrong[0],wrong[1],wrong[2],1,0,wrong[3])
		_need(wrong[4] in station.status.text.to_lower() and expenses.rows().is_empty(),"Taken or explained otherwise: %s: %s" % [wrong,station.status.text])
		_need(_field(station,"Amount, such as 12.50").text == wrong[1],"A refused amount was cleared: %s" % [wrong])
	_type(station,"2026-01-01","1","USD",0,0,"")
	_need(station.status.text == "Choose what the cost was for.","Nothing chosen: " + station.status.text)
	for wrong: Array in [["gemini","research"],["claude","sales"],["","" ]]:
		_need(not expenses.add("2026-01-01","1","USD",wrong[0],wrong[1],"").ok,"An unknown choice was taken: %s" % [wrong])
	_need("note" in expenses.add("2026-01-01","1","USD","other","","n".repeat(81)).get("error","") and "note" in expenses.add("2026-01-01","1","USD","other","","two\nlines").get("error",""),"A long note was taken")
	_need(FileAccess.get_file_as_string(profile.path) == before,"A refused expense changed the profile")

	# Typed on the page, shown newest first.
	for row: Array in TYPED:
		_type(station,row[0],row[1],row[2],row[3],row[4],row[5])
		_need(station.status.text == "Expense saved locally." and row[6] in _lines(station),"Not listed: %s: %s %s" % [row[6],station.status.text,_lines(station)])
	_need(_field(station,"Currency, three letters").text == "JPY" and _field(station,"Amount, such as 12.50").text.is_empty(),"The next form starts otherwise")
	var shown := Array(_lines(station)).filter(func(line: String) -> bool: return line.begins_with("202"))
	_need(shown == [TYPED[4][6],TYPED[3][6],TYPED[1][6],TYPED[0][6],TYPED[2][6]],"Other order: %s" % [shown])
	_need("5 expenses of at most 200. In all: 9999999 JPY · 7.0305 EUR · 12.80 USD" in _lines(station),"Other sum: %s" % [_lines(station)])

	# The report holds sums and no note, and the saved file is the reviewed text. 0.1 and 0.2 make 0.30.
	var want := {"entries":5,"first_date":"2024-02-29","last_date":"2026-03-01","totals":{"USD":"12.80","EUR":"7.0305","JPY":"9999999"},
		"by_month":{"2024-02":{"USD":"0.20"},"2026-02":{"USD":"12.50"},"2026-03":{"USD":"0.10","EUR":"7.0305","JPY":"9999999"}},
		"by_source":{"claude":{"USD":"12.50"},"openai":{"USD":"0.30"},"ollama":{"JPY":"9999999"},"other":{"EUR":"7.0305"}},
		"by_department":{"none":{"USD":"0.10"},"operations":{"EUR":"7.0305"},"engineering":{"USD":"0.20"},"research":{"USD":"12.50"},"creative":{"JPY":"9999999"}},
		"coverage":TypedExpenses.COVERAGE}
	_press(station,REPORT)
	var lines := _lines(station)
	for line: String in ["Typed expenses","5 expenses, 2024-02-29 to 2026-03-01","In all: 9999999 JPY · 7.0305 EUR · 12.80 USD","2026-03: 9999999 JPY · 7.0305 EUR · 0.10 USD","2026-02: 12.50 USD",
			"For GPT · OpenAI API: 0.30 USD","For something else: 7.0305 EUR","Research: 12.50 USD","No department: 0.10 USD",TypedExpenses.COVERAGE,UNAVAILABLE]:
		_need(line in lines,"Not in the report: %s: %s" % [line,lines])
	var payload := ""
	for item in station.features.get_children():
		if item is TextEdit: payload = item.text
	var report: Dictionary = JSON.parse_string(payload)
	_need(report.get("typed_expenses",{}).recursive_equal(JSON.parse_string(JSON.stringify(want)),8),"Other sums: %s" % [report.get("typed_expenses")])
	report.erase("typed_expenses")
	_need(report.recursive_equal(JSON.parse_string(JSON.stringify(bare)),8),"The rest of the report changed")
	for row: Array in TYPED: _need(row[5].is_empty() or not row[5] in payload + "\n".join(lines),"A note is in the report")
	_press(station,"Save this report locally as JSON")
	_need(FileAccess.get_file_as_string(station.info.text.trim_prefix("Saved to: ")) == payload,"The saved file is another text: " + station.info.text)

	# Reopened: the same rows, whole numbers, the same report text.
	var again := Profile.new(profile.path)
	var reader := Afterhours.new(again,Workbench.new(again,false))
	_need(reader.expenses.rows() == expenses.rows() and not reader.expenses.unreadable(),"Reopened otherwise: %s" % [reader.expenses.rows()])

	# A report that was reviewed before another expense is not saved.
	_need(expenses.add("2026-03-02","1","USD","other","","Late").ok and station.afterhours.save_report(payload,usage).get("error","") == "The records changed. Review a fresh report.","A stale report was saved")

	# Removing asks first, takes that row and no other, and never gives its number out again.
	_open(station)
	var late := "2026-03-02 · 1 USD · something else · No department · Late"
	_press(station,"Remove…","Remove " + late)
	_need(late in _lines(station),"The question does not name the expense")
	_press(station,"Keep it")
	_press(station,"Remove…","Remove " + TYPED[0][6])
	_need(TYPED[0][6] in _lines(station),"The question names another expense")
	_press(station,"Keep it")
	_need(expenses.rows().size() == 6,"Keeping removed it")
	var row: Dictionary = expenses.rows()[0]
	_press(station,"Remove…","Remove " + late)
	_press(station,"Remove it")
	_need(station.status.text == "Expense removed." and expenses.rows().size() == 5 and not late in _lines(station),"Not removed: " + station.status.text)
	_need(not expenses.remove(row).ok and expenses.rows().size() == 5,"Removed twice")
	_need(expenses.add("2026-03-02","1","USD","other","","").ok and expenses.rows()[0].id == 7 and expenses.remove(expenses.rows()[0]).ok,"A number was given out again")

	# A save that fails changes nothing, also the first one of a profile.
	var blocked := ProjectSettings.globalize_path(profile.path + ".tmp")
	DirAccess.make_dir_absolute(blocked)
	_open(station)
	_type(station,"2026-03-03","3","USD",1,0,"")
	_need("Could not save" in station.status.text and expenses.rows().size() == 5 and _field(station,"Amount, such as 12.50").text == "3","A failed save: " + station.status.text)
	_need("Could not save" in expenses.remove(expenses.rows()[0]).get("error","") and expenses.rows().size() == 5,"A failed removal")
	var kept: Dictionary = profile.state.expenses
	profile.state.erase("expenses")
	_need(not expenses.add("2026-03-03","3","USD","other","","").ok and not profile.state.has("expenses"),"A failed first save left something")
	profile.state.expenses = kept
	DirAccess.remove_absolute(blocked)

	# Saved in another form: shown as such, nothing saved over it, and no report made from it.
	var good: Dictionary = profile.state.expenses.duplicate(true)
	for damage: Callable in [func(d: Dictionary) -> void: d.more = 1, func(d: Dictionary) -> void: d.next = 5, func(d: Dictionary) -> void: d.next = "9", func(d: Dictionary) -> void: d.rows = {},
			func(d: Dictionary) -> void: d.rows[0].id = d.rows[1].id, func(d: Dictionary) -> void: d.rows[0].id = 1.5, func(d: Dictionary) -> void: d.rows[0].amount = 12.5, func(d: Dictionary) -> void: d.rows[0].amount = "12.5",
			func(d: Dictionary) -> void: d.rows[0].amount = "-4", func(d: Dictionary) -> void: d.rows[0].currency = "usd", func(d: Dictionary) -> void: d.rows[0].source = "gemini", func(d: Dictionary) -> void: d.rows[0].department = "sales",
			func(d: Dictionary) -> void: d.rows[0].date = "2026-02-30", func(d: Dictionary) -> void: d.rows[0].tax = "1", func(d: Dictionary) -> void: d.rows[0].erase("note"), func(d: Dictionary) -> void: d.rows[0].note = "a\u202eb", func(d: Dictionary) -> void: d.rows[0] = "x"]:
		var broken := good.duplicate(true)
		damage.call(broken)
		_refused(station,broken)
	_refused(station,["a list"])
	_refused(station,5)
	profile.state.expenses = good

	# At the limit nothing is added, and older ones are a press away.
	for number: int in range(TypedExpenses.LIMIT - good.rows.size()):
		good.rows.append({"id":int(good.next) + number,"date":"2025-01-01","amount":"1","currency":"USD","source":"other","department":"","note":"%d" % number})
	good.next = int(good.next) + TypedExpenses.LIMIT
	profile.state.expenses = good
	_open(station)
	_need(_rows(station) == 20,"%d are listed at first" % _rows(station))
	_type(station,"2026-03-03","3","USD",1,0,"")
	_need("full" in station.status.text and expenses.rows().size() == TypedExpenses.LIMIT,"One more than the limit: " + station.status.text)
	_press(station,"Show older ones (180 more)")
	_press(station,"Show older ones (120 more)")
	_press(station,"Show older ones (60 more)")
	_need(_rows(station) == TypedExpenses.LIMIT,"Not all can be listed: %d" % _rows(station))

	# A window that may not save shows the list and changes nothing.
	profile.read_only = true
	_open(station)
	_need(_button(station,ADD).disabled and _button(station,"Remove…").disabled and _rows(station) == 20,"A second window can change the list")
	_need(not expenses.add("2026-03-03","3","USD","other","","").ok and "read-only" in expenses.remove(expenses.rows()[0]).get("error",""),"A second window changed the list")
	profile.read_only = false
	finished = true

func _rows(station: Node) -> int:
	return station.features.get_children().filter(func(item: Node) -> bool: return item is Button and item.text == "Remove…").size()

func _refused(station: Node, broken: Variant) -> void:
	station.profile.state.expenses = broken
	var expenses: RefCounted = station.afterhours.expenses
	_need(expenses.unreadable() and not expenses.add("2026-01-01","1","USD","other","","").ok and not expenses.remove({}).ok,"Read as whole: %s" % [broken])
	_need(is_same(station.profile.state.expenses,broken),"Changed: %s" % [broken])
	_open(station)
	_need(TypedExpenses.UNREADABLE in _lines(station) and _button(station,ADD) == null,"The page does not say so: %s" % [broken])
	_need("saved expenses" in station.afterhours.operations_report(station.core.usage).get("error",""),"A report was made from %s" % [broken])
