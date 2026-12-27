extends RefCounted
## Optional fictional local simulation. No file, model, process or network IO.
const DAY_MS := 24000
const NIGHT_MS := 16000
const MAX_STEP_MS := 250
const MAX_ENERGY := 100.0
const RECOVERY_PER_SECOND := 5.0
const NIGHT_DRAIN_PER_SECOND := 3.0
const SUPPLY_RECOVERY := 25.0
var enabled := false
var calm := false
var seed := -1
var count := 0
var elapsed_ms := 0
var last_ms := 0
var energy := MAX_ENERGY
var supplies := 0
var collected: Dictionary = {}
var safe := false
var notice := ""

static func marker_local(value: int,index: int,total: int) -> Vector3:
	if value<0 or value>9999 or index<0 or index>=total or total<1 or total>64: return Vector3.INF
	var signature := ("retail-fiction/v1:%d:%d" % [value,index]).sha256_text()
	var side := -1.0 if signature.substr(0,2).hex_to_int()%2==0 else 1.0
	var x := 5.5 if signature.substr(2,2).hex_to_int()%2==0 else 10.5
	return Vector3(x,0.35,side*2.85)

func start(value: int,total: int,now_ms: int) -> bool:
	if enabled or value<0 or value>9999 or total<1 or total>64 or now_ms<0: return false
	disable()
	enabled=true
	seed=value
	count=total
	last_ms=now_ms
	notice="Fictional mode only. No access or movement restrictions."
	return true

func disable() -> void:
	enabled=false
	calm=false
	seed=-1
	count=0
	elapsed_ms=0
	last_ms=0
	energy=MAX_ENERGY
	supplies=0
	collected.clear()
	safe=false
	notice=""

func night() -> bool:
	return enabled and elapsed_ms%(DAY_MS+NIGHT_MS)>=DAY_MS

func tick(now_ms: int,at_safe: bool,paused: bool) -> void:
	if not enabled or now_ms<last_ms: return
	var delta := mini(now_ms-last_ms,MAX_STEP_MS)
	last_ms=now_ms
	if paused: return
	safe=at_safe
	# Split at fictional phase boundary, so drain is never charged to day.
	var cycle := elapsed_ms%(DAY_MS+NIGHT_MS)
	var remaining := delta
	while remaining>0:
		var dark := cycle>=DAY_MS
		var boundary := DAY_MS+NIGHT_MS if dark else DAY_MS
		var step := mini(remaining,boundary-cycle)
		if safe:
			energy=minf(MAX_ENERGY,energy+float(step)*RECOVERY_PER_SECOND/1000.0)
		elif dark:
			energy=maxf(0.0,energy-float(step)*NIGHT_DRAIN_PER_SECOND/1000.0)
		remaining-=step
		cycle=(cycle+step)%(DAY_MS+NIGHT_MS)
	elapsed_ms+=delta

func collect(index: int,near: bool) -> bool:
	if not enabled: return false
	if index<0 or index>=count or not near:
		notice="Move to this aisle's marked side supply first."
		return false
	if collected.has(index):
		notice="This aisle's fictional supply was already collected."
		return false
	collected[index]=true
	supplies+=1
	notice="One fictional supply collected."
	return true

func use_supply() -> bool:
	if not enabled: return false
	if supplies<1:
		notice="No fictional supplies to use."
		return false
	if energy>=MAX_ENERGY:
		notice="Fictional energy is already full."
		return false
	supplies-=1
	energy=minf(MAX_ENERGY,energy+SUPPLY_RECOVERY)
	notice="Used one fictional supply."
	return true

func text() -> String:
	if not enabled: return "Optional fictional mode; off. Real tools remain available."
	return "Fictional %s · %d energy · %d supplies · %d/%d collected\n%s · %s" % [
		"night" if night() else "day",ceili(energy),supplies,collected.size(),count,
		"Rest zone" if safe else "Outside rest zone",notice
	]
