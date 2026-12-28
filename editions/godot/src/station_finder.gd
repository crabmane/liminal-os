extends RefCounted
## One box that finds a page, a district or a crew member and opens it, as the Electron edition's
## Station Finder does. What is typed is only compared with the names below. It is never run, saved or
## sent, and opening a page here is the same as pressing its own button.

const CrewChat = preload("res://src/crew_chat.gd")
const Concourse = preload("res://src/concourse.gd")

const ENTRY := "Find a page, district or crew member"
const SCOPES := {">":"App", "#":"District", "@":"Crew"}
const KINDS := {"App":"Page", "District":"District", "Crew":"Crew"}
const HELP := "Type part of a name, or a district's number. Enter opens the first match. Start with > for pages only, # for districts or @ for crew. What you type is not saved."
const NONE := "No matches. Try a page, a district number or a crew name."

var ui: Control
var found: VBoxContainer
var count: Label
var rows: Array = []
var shown: Array = []

## The marked letters of the Latin alphabets, by the letter under the mark. The engine can strip marks as
## well, but it then logs an error for every text it is given.
const MARKED := {"a":"àáâãäåāăą", "c":"çćĉċč", "d":"ď", "e":"èéêëēĕėęě", "g":"ĝğġģ", "h":"ĥ", "i":"ìíîïĩīĭį", "j":"ĵ", "k":"ķ", "l":"ĺļľ", "n":"ñńņň", "o":"òóôõöōŏő", "r":"ŕŗř", "s":"śŝşšſ", "t":"ţť", "u":"ùúûüũūŭůűų", "w":"ŵ", "y":"ýÿŷ", "z":"źżž"}

## Small letters, without accents.
static func fold(words: String) -> String:
	var plain := ""
	for letter: String in words.to_lower():
		var code := letter.unicode_at(0)
		# A mark written as a character of its own, as macOS names files.
		if code >= 0x300 and code <= 0x36f: continue
		if code > 127:
			for under: String in MARKED:
				if MARKED[under].contains(letter): letter = under
		plain += letter
	return plain

static func entry(kind: String, key: String, label: String, code: String, words: String, open := Callable()) -> Dictionary:
	return {"kind":kind, "key":key, "label":label, "open":open, "search":{"label":fold(label), "code":fold(code), "terms":fold(words)}}

## Every row that holds all the typed words, best first: the whole name or number, then a name that starts
## with what was typed, then names that hold it, then what is said about a row. Rows that are as good as
## each other keep their order.
static func matches(from: Array, query: String) -> Array:
	var typed := fold(query.strip_edges())
	var scope := str(SCOPES.get(typed.left(1),""))
	if not scope.is_empty(): typed = typed.substr(1).strip_edges()
	var words := typed.split(" ",false)
	var ranked: Array = [[],[],[],[]]
	for row: Dictionary in from:
		if not scope.is_empty() and row.kind != scope: continue
		var at: Dictionary = row.search
		var all := true
		var named := true
		for word: String in words:
			var in_name: bool = at.label.contains(word)
			named = named and in_name
			all = all and (in_name or at.code.contains(word) or at.terms.contains(word))
		if not all: continue
		var rank := 3
		if typed.is_empty() or typed in [at.label,at.code]: rank = 0
		elif at.label.begins_with(typed): rank = 1
		elif named: rank = 2
		ranked[rank].append(row)
	return ranked[0] + ranked[1] + ranked[2] + ranked[3]

## The pages: what each is called, the district whose button opens it, and other words for it.
func pages(station: Control) -> Array:
	return [
		["Command Mode · task board","nexus","shared command mode tasks jobs approvals workflows · task dependencies",station._task_board],
		["Comfort and display","nexus","settings lighting motion effects reading size keyboard focus make check local recovery copy backup restore",station._settings],
		["Discord status","nexus","settings presence",station._discord_page],
		["Usage and limits","nexus","tokens requests provider ledger",station._usage_panel],
		["Count an exported session file","nexus","claude code codex capture jsonl usage",station.capture_panel.open.bind(station)],
		["Offline sample check (not AI)","engineering","open arcade qa fixture test",station._sample],
		["Sample guide checks","engineering","workflow builder night shift patch",station.guide_check_panel.open.bind(station)],
		["Latest receipt","mall","open latest receipt patch result",station._receipt],
		["Archive","archive","open local archive shared archive notes import",station._archive],
		["Crew Quarters · model chat","residential","shared crew quarters crew chat · june, kit, and moss",station._crew_roster],
		["HR Department","residential","hire fire sub-agent staff",station._hr_department],
		["Teams and leads","residential","sub-agent staff report",station._teams],
		["Crew Permissions","residential","local work allow approval",station._crew_permissions],
		["Crew Memory","residential","archive references",station._memory_roster],
		["Manage local crew identities","residential","traveler custom crew file",station._custom_crew_panel],
		["World Directory","hypernet","world directory · eternal transit train travel worlds",station._world_panel],
		["Plan a destination","hypernet","train route travel",station._journey_plan.bind(station.traveler)],
		["ETERNAL TRANSIT carriage desk","hypernet","open eternal transit carriage desk train pinned task",station._rail_workspace.bind(station.traveler)],
		[Concourse.ENTRY,"hypernet","platform 13 walk",station._concourse],
		["SOMNIA field journal","","dream world observation outpost",station._somnia],
		["AFTERHOURS operations floor","","office departments brief handoff usage",station._afterhours_floor],
		["Typed expenses","","afterhours money cost",station._typed_expenses],
		["Measured operations report","","afterhours tokens usage",station._afterhours_report],
		["DEAD SIGNAL local review terminal","","count search folder source file",station._dead_signal_terminal],
		["CROSSROADS story depot","","universe canon draft character",station.crossroads_panel.open.bind(station)],
		["ABYSSAL evidence archive","","claim citation document report",station.abyssal_panel.open.bind(station)],
		["POOLNET focus sanctuary","","timer ventilation sound writing",station.poolnet_panel.open.bind(station)],
		["Community world manifests","","catalog room bundle install",station.world_packages_panel.open.bind(station)],
		["Colony simulation","botanical","game garden research lab factions casebook crew life",station.colony_panel.open.bind(station,true)],
		["Generated wings","backrooms","rooms buildings furnish server room",station.wings_panel.open.bind(station,true)],
	]

func entries(station: Control) -> Array:
	var all: Array = []
	var districts: Dictionary = station.atlas.districts
	for page: Array in pages(station):
		# The concourse is on the mall's floor, and nobody walks there from another world.
		if page[0] == Concourse.ENTRY and station.world_window.visible: continue
		var where: String = "" if page[1].is_empty() else str(districts[page[1]].name)
		all.append(entry("App","App:" + page[0],page[0],"",page[2] + " " + where,page[3]))
	for d: Dictionary in station.atlas.data.districts:
		all.append(entry("District","District:" + d.id,d.name,d.n,d.landmark + " " + d.role,station._select.bind(d.id)))
	for name: String in CrewChat.ROLES:
		all.append(entry("Crew","Crew:" + name,name,"",str(CrewChat.ROLES[name]),station._show_chat.bind(name,"")))
	for member: Dictionary in station.multiverse.roster.staff():
		var id := str(member.id)
		all.append(entry("Crew","Crew:" + id,station._memory_name(id),"","sub-agent" if member.has("lead") else "traveler",station._show_chat.bind(id,"")))
	return all

func open(station: Control) -> void:
	ui = station
	ui._clear_details()
	ui.title.text = "Find"
	ui.info.text = HELP
	rows = entries(ui)
	var field := LineEdit.new()
	field.accessibility_name = ENTRY
	field.placeholder_text = "Page, district number or crew name"
	field.max_length = 80
	ui.features.add_child(field)
	count = ui._label("")
	count.accessibility_live = AccessibilityServer.LIVE_POLITE
	ui.features.add_child(count)
	found = VBoxContainer.new()
	ui.features.add_child(found)
	ui._btn("Back to district",ui._select.bind(ui.selected))
	field.text_changed.connect(_show)
	field.text_submitted.connect(func(_typed: String) -> void:
		if not shown.is_empty(): _go(shown[0]))
	field.gui_input.connect(func(event: InputEvent) -> void:
		if event.is_action_pressed("ui_down") and found.get_child_count() > 0:
			field.accept_event()
			found.get_child(0).grab_focus())
	_show("")
	field.grab_focus()
	field.edit()

func _show(typed: String) -> void:
	shown = matches(rows,typed)
	count.text = NONE if shown.is_empty() else "%d %s" % [shown.size(),"match" if shown.size() == 1 else "matches"]
	for old: Node in found.get_children():
		found.remove_child(old)
		old.queue_free()
	for row: Dictionary in shown:
		var button := Button.new()
		button.text = "%s · %s" % [KINDS[row.kind],row.label]
		# A crew name can be longer than the panel is wide.
		button.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		button.tooltip_text = row.label
		button.pressed.connect(_go.bind(row))
		found.add_child(button)

## Open it, and leave the keyboard on its first control where the page itself put it nowhere.
func _go(row: Dictionary) -> void:
	var station := ui
	# Not every page has a heading of its own, and this one's would stay above it.
	station.title.text = row.label
	station.info.text = ""
	row.open.call()
	if station.get_viewport().gui_get_focus_owner() == null: station._open_shared_tool(func() -> void: pass)
