extends VBoxContainer
## A page-local view of one validated catalog selection. No provider, files,
## credentials, dispatch or persistence. Host snapshot only on explicit action.
const ReviewMath=preload("local_ai_review_math.gd")
const Estimator=preload("local_ai_estimator.gd")
const EMPTY:="Select one listed model, then review this device."
var choice:OptionButton
var review_button:Button
var result:Label
var _scope:Callable
var _measure:Callable
var _rows:Array=[]
var _chosen:=-1
var _epoch:=0

func _ready()->void:
	var named_choice := OptionButton.new()
	named_choice.accessibility_name = "One daemon-reported model"
	choice = named_choice
	choice.fit_to_longest_item=false
	add_child(choice)
	review_button=Button.new()
	review_button.text="Review this device for selected model"
	add_child(review_button)
	result=Label.new()
	result.accessibility_name="Selected model hardware-fit result"
	result.accessibility_live=AccessibilityServer.LIVE_POLITE
	result.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART
	add_child(result)
	choice.item_selected.connect(_select)
	review_button.pressed.connect(_review)
	clear()

func bind(scope:Callable,measure:Callable)->void:
	_scope=scope
	_measure=measure

func _current()->bool:
	return is_inside_tree() and is_visible_in_tree() and _scope.is_valid() and _scope.call()

func clear()->void:
	_epoch+=1
	_rows=[]
	_chosen=-1
	if not is_instance_valid(choice): return
	choice.clear()
	choice.add_item("Choose a listed model")
	choice.select(0)
	choice.disabled=true
	review_button.disabled=true
	result.text=EMPTY

func replace(rows:Variant)->bool:
	clear()
	var ticket:=_epoch
	if not _current() or ticket!=_epoch: return false
	# Use the same estimator's strict exact envelope validation. With
	# unknown memory it performs no device measurement or recommendation.
	var validated:=Estimator.evaluate({"format":Estimator.FORMAT,"machine":{"totalMB":null,"freeMB":null},"models":rows,
		"settings":{"task":"conversation","preference":"balanced","gaming":false}})
	if validated.has("error"): return false
	for row:Dictionary in rows:
		_rows.append({"name":row.name,"sizeBytes":row.sizeBytes})
		choice.add_item(row.name)
	choice.select(0)
	choice.disabled=_rows.is_empty()
	return true

func _select(index:int)->void:
	_epoch+=1
	_chosen=-1
	result.text=EMPTY
	review_button.disabled=true
	if not _current() or index!=choice.selected or index<1 or index>_rows.size(): return
	_chosen=index-1
	review_button.disabled=false

func _review()->void:
	var ticket:=_epoch
	if not _current() or ticket!=_epoch or _chosen<0 or _chosen>=_rows.size() or choice.selected!=_chosen+1 or not _measure.is_valid(): return
	var row:Dictionary=_rows[_chosen].duplicate(true)
	var selected:=_chosen
	var host:Variant=_measure.call()
	# The snapshot belongs only to this exact page, row and selection
	# generation. A→B→A signals invalidate it even with identical names.
	if not _current() or ticket!=_epoch or _chosen!=selected or selected<0 or selected>=_rows.size() or choice.selected!=selected+1 or _rows[selected]!=row: return
	if not host is Dictionary: return
	var measured:=ReviewMath.review(host,row.name,"" if row.sizeBytes==null else str(row.sizeBytes),false)
	result.text=ReviewMath.report(host,measured).replace("Manual model metadata (not verified):","Daemon-reported model metadata (not verified):")

func _exit_tree()->void:
	clear()
	_scope=Callable()
	_measure=Callable()
