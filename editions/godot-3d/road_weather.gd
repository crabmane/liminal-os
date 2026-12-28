extends Node
## One request at a time, only while the operator has opted in on this visit.
signal changed(sample: Dictionary, caption: String)
const URL := "https://api.open-meteo.com/v1/forecast?latitude=%.1f&longitude=%.1f&current=weather_code,temperature_2m,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m,is_day&daily=sunrise,sunset&timeformat=unixtime&timezone=auto&forecast_days=2"
const CODES := [0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99]
var endpoint := ""
var due := 0
var last := {}
var active: HTTPRequest
var failed := false

static func valid(c: Dictionary, now: int) -> bool:
	for field: String in ["time","weather_code","temperature_2m","cloud_cover","precipitation","wind_speed_10m","wind_direction_10m","is_day"]:
		if typeof(c.get(field)) not in [TYPE_INT, TYPE_FLOAT] or not is_finite(c[field]): return false
	return c.weather_code == int(c.weather_code) and int(c.weather_code) in CODES and (c.is_day == 0 or c.is_day == 1) and c.cloud_cover >= 0 and c.cloud_cover <= 100 \
		and c.precipitation >= 0 and c.precipitation < 500 and absf(c.temperature_2m) <= 100 \
		and c.wind_speed_10m >= 0 and c.wind_speed_10m <= 500 and c.wind_direction_10m >= 0 \
		and c.wind_direction_10m <= 360 and c.time <= now + 300 and c.time >= now - 1800

func start(lat: String, lon: String) -> void:
	if not lat.is_valid_float() or not lon.is_valid_float() or not is_finite(lat.to_float()) or not is_finite(lon.to_float()) or absf(lat.to_float()) > 90 or absf(lon.to_float()) > 180:
		changed.emit(last, "Enter latitude ±90 and longitude ±180.")
		return
	if not endpoint.is_empty(): return
	endpoint = URL % [lat.to_float(), lon.to_float()]
	changed.emit({}, "Connecting to Open-Meteo… · simulated until connected")
	_request()

func stop() -> void:
	endpoint = ""
	if active:
		active.cancel_request()
		active.queue_free()
		active = null
	last = {}
	failed = false
	changed.emit({}, "Offline · simulated rain · device clock")

func _process(_delta: float) -> void:
	if endpoint.is_empty(): return
	var now := int(Time.get_unix_time_from_system())
	if not last.is_empty() and not valid(last,now):
		last = {}
		changed.emit({}, "Weather expired · simulated rain · retrying")
	if not active and Time.get_ticks_msec() >= due: _request()

func _request() -> void:
	var req := HTTPRequest.new()
	active = req
	req.max_redirects = 0
	req.timeout = 10
	req.body_size_limit = 32768
	add_child(req)
	req.request_completed.connect(func(result: int, code: int, _headers: PackedStringArray, bytes: PackedByteArray):
		if req != active: return
		var data: Variant = JSON.parse_string(bytes.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS and code == 200 else null
		_complete(data)
	)
	if req.request(endpoint) != OK: _complete(null)

func _complete(data: Variant) -> void:
	active.queue_free()
	active = null
	var now := int(Time.get_unix_time_from_system())
	failed = not (data is Dictionary and data.get("current") is Dictionary and valid(data.current,now))
	due = Time.get_ticks_msec() + (180000 if failed else 900000)
	if not failed:
		var c: Dictionary = data.current
		last = c
		var d: Variant = data.get("daily")
		if d is Dictionary and d.get("sunrise") is Array and d.get("sunset") is Array and d.sunrise.size() == 2 and d.sunset.size() == 2:
			for i in 2:
				if typeof(d.sunrise[i]) in [TYPE_FLOAT,TYPE_INT] and typeof(d.sunset[i]) in [TYPE_FLOAT,TYPE_INT] and d.sunrise[i] <= now + 43200 and d.sunset[i] >= now - 3600 and d.sunrise[i] < d.sunset[i]:
					last.rise = d.sunrise[i]
					last.set_at = d.sunset[i]
					break
	if last.is_empty():
		changed.emit({}, "Weather unavailable · simulated rain · retrying")
	else:
		var utc := Time.get_time_string_from_unix_time(int(last.time))
		changed.emit(last, "%s · %.1f °C · %.0f km/h · %s UTC · Open-Meteo" % ["Cached" if failed else "Current model",last.temperature_2m,last.wind_speed_10m,utc])
