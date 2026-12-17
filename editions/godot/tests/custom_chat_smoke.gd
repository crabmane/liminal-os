extends SceneTree

const Station = preload("res://Main.tscn")
const Roster = preload("res://src/custom_crew.gd")
const Profile = preload("res://src/profile.gd")
const Policy = preload("res://src/agent_policy.gd")
const MODEL := "fixture-only:local"
const PROMPT := "Custom permission fixture"

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	if not "--custom-chat-http-smoke" in OS.get_cmdline_user_args():
		quit(1)
		return
	var station := Station.instantiate()
	root.add_child(station)
	var core: Node = station.core
	var chat: Node = core.crew_chat
	var policy: RefCounted = core.permissions
	var roster := Roster.new(core.profile)
	var first := str(roster.create("River").get("id",""))
	var other := str(roster.create("River").get("id",""))
	var ok := not first.is_empty() and not other.is_empty() and first != other
	ok = ok and chat.preview_chat(first,MODEL,PROMPT,true).has("error")
	ok = ok and policy.set_permission(first,"claude",true).has("error")
	ok = ok and policy.set_permission(first,"openai",true).has("error")
	ok = ok and policy.set_permission(first,"archive_context",true).has("error")
	ok = ok and policy.set_permission(first,"ollama",true).get("ok",false)
	ok = ok and not policy.rules(other).ollama
	ok = ok and policy.set_permission(other,"ollama",true).get("ok",false)
	ok = ok and chat.preview_chat(first,MODEL,PROMPT,true,"claude").has("error")
	ok = ok and chat.preview_chat(first,MODEL,PROMPT,true,"ollama","Never attach this").has("error")
	ok = ok and chat.preview_chat(first,MODEL,PROMPT,false).has("error")
	var request: Dictionary = chat.preview_chat(first,MODEL,PROMPT,true)
	var proof := str(request.get("fingerprint",""))
	ok = ok and not proof.is_empty() and not str(request.get("body","")).contains(first)
	ok = ok and core.send_chat(other,MODEL,PROMPT,true,proof,"ollama").has("error")
	ok = ok and core.send_chat(first,MODEL,"Changed",true,proof,"ollama").has("error")
	ok = ok and chat.send(first,MODEL,PROMPT,true,proof,"ollama","",1).has("error")
	ok = ok and core.workbench.add("Not an authorized worker","model",first).has("error")
	ok = ok and roster.rename(first,"Willow").get("ok",false)
	var reloaded := Policy.new(Profile.new(core.profile.path))
	ok = ok and reloaded.rules(first).ollama and reloaded.audit().size() == 2
	ok = ok and policy.set_permission(first,"ollama",false).get("ok",false)
	ok = ok and core.send_chat(first,MODEL,PROMPT,true,proof,"ollama").has("error")
	ok = ok and not Policy.new(Profile.new(core.profile.path)).rules(first).ollama
	ok = ok and policy.set_permission(first,"ollama",true).get("ok",false)
	ok = ok and core.send_chat(first,MODEL,PROMPT,true,proof,"ollama").get("ok",false)
	for tick: int in range(160):
		if chat.running.is_empty(): break
		await create_timer(.025).timeout
	var saved: Dictionary = Profile.new(core.profile.path).state.crew_chat
	var turns: Array = saved.get(first,[])
	ok = ok and turns.size() == 1 and not saved.has(other)
	if turns.size() == 1:
		ok = ok and turns[0].get("answer") == "Loopback protocol verified."
	if ok: print("GODOT_CUSTOM_CHAT_OK")
	else: push_error("Custom crew permission or transport smoke failed.")
	quit(0 if ok else 1)
