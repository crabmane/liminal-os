extends Node
## Manual read-only release discovery. No asset request, credentials, downloaded code,
## automatic check, installer, extracted files, execution or profile write.
signal changed
const ENDPOINT := "https://api.github.com/repos/crabmane/liminal-os/releases/latest"
const RELEASES := "https://github.com/crabmane/liminal-os/releases"
const HTTP_TIMEOUT := 8.0
const MAX_BODY := 131072
const HEADERS := ["Accept: application/vnd.github+json","User-Agent: LIMINAL-OS-Godot-Update","X-GitHub-Api-Version: 2022-11-28","Accept-Encoding: identity"]
const EDITION := "godot-2d"
const EDITION_3D := "godot-3d"
var outcome := {"state":"idle","message":"No update request has been sent."}
var waiting := false
var _http: HTTPRequest
var _epoch := 0

static func _matching(pattern: String, value: String) -> bool:
	var re := RegEx.new()
	return re.compile(pattern) == OK and re.search(value) != null

## Stable tags only. No lexical ordering, prereleases, build suffixes or path characters.
static func version_parts(value: Variant) -> Array[int]:
	var empty: Array[int] = []
	if not value is String or not _matching("\\Av?(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})\\z",value): return empty
	var parts: Array[int] = []
	for token: String in value.trim_prefix("v").split("."): parts.append(int(token))
	return parts

static func compare_versions(a: Array[int], b: Array[int]) -> int:
	for index: int in range(3):
		if a[index] != b[index]: return -1 if a[index] < b[index] else 1
	return 0

## This currently recognizes the documented Godot 2D archive names only if they
## are actual published Release assets, never short-lived Actions preview artifacts.
static func expected_asset(edition: String, platform: String, arch: String) -> String:
	if edition != EDITION: return ""
	match platform:
		"Windows":
			if arch == "x86_64": return "LIMINAL-OS-Godot-windows-x64.zip"
		"Linux":
			if arch == "x86_64": return "LIMINAL-OS-Godot-linux-x64.zip"
			if arch == "arm64": return "LIMINAL-OS-Godot-linux-arm64.zip"
		"macOS":
			if arch in ["x86_64","arm64"]: return "LIMINAL-OS-Godot-macos.zip" # documented Universal 2 archive
	return ""

static func release_url(tag: Variant = null) -> String:
	return RELEASES if not tag is String or not tag.begins_with("v") or version_parts(tag).is_empty() else RELEASES + "/tag/" + str(tag)

static func _answer(state: String, message: String) -> Dictionary:
	return {"state":state,"message":message}

# Render only bounded plain text from the publisher; no markdown, links or instructions
# interpreted by the application. Remove display controls, including bidi overrides.
static func _notes(value: Variant) -> String:
	if not value is String: return ""
	var result := ""
	var count := mini(value.length(),1600)
	for i: int in range(count):
		var n: int = value.unicode_at(i)
		if n == 10: result += "\n"
		elif n < 32 or (n >= 127 and n <= 159) or n in [0x061C,0x200B,0x200E,0x200F,0x2028,0x2029,0xFEFF] or (n >= 0x202A and n <= 0x202E) or (n >= 0x2066 and n <= 0x2069): result += " "
		else: result += value[i]
	return result + ("\n[Release notes shortened; see official release page.]" if value.length() > count else "")

static func _size_valid(value: Variant) -> bool:
	return (value is int or value is float) and value >= 1 and value <= 4294967296 and value == floor(value)

## The service compares only GitHub's designated latest public stable release, not
## an arbitrary tag or all historical releases. Transport errors do not imply up-to-date.
static func decode(result: int, code: int, payload: PackedByteArray, local: String,
		platform: String, arch: String, edition: String = EDITION) -> Dictionary:
	var installed := version_parts(local)
	if installed.is_empty() or local.begins_with("v"): return _answer("error","This build has no supported stable version number. No update can be selected.")
	if result == HTTPRequest.RESULT_BODY_SIZE_LIMIT_EXCEEDED or payload.size() > MAX_BODY:
		return _answer("error","Release response exceeded the local size limit.")
	if result == HTTPRequest.RESULT_REDIRECT_LIMIT_REACHED:
		return _answer("error","Redirect refused. No release metadata was accepted.")
	if result != HTTPRequest.RESULT_SUCCESS:
		return _answer("error","Could not check the official GitHub release. Check the connection or try again manually.")
	if code >= 300 and code < 400: return _answer("error","Redirect refused. No release metadata was accepted.")
	if code == 404: return _answer("no_release","No public stable release is available from the official endpoint (HTTP 404). Actions previews are not releases.")
	if code == 403 or code == 429: return _answer("error","GitHub refused or rate-limited this public request. Try again later manually.")
	if code != 200: return _answer("error","GitHub returned HTTP %d. Update availability is unknown." % code)
	var raw := payload.get_string_from_utf8()
	if raw.to_utf8_buffer() != payload: return _answer("error","Release response is not valid UTF-8.")
	var parser := JSON.new()
	if parser.parse(raw) != OK or not parser.data is Dictionary:
		return _answer("error","Release response is not a supported JSON object.")
	var release: Dictionary = parser.data
	var tag: Variant = release.get("tag_name")
	var remote := version_parts(tag)
	if remote.is_empty() or not str(tag).begins_with("v") or not release.get("draft") is bool or not release.get("prerelease") is bool or release.draft or release.prerelease:
		return _answer("error","No supported published stable version was returned.")
	var published: Variant = release.get("published_at")
	if not published is String or not _matching("\\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\\z",published) or release.get("html_url") != release_url(tag):
		return _answer("error","Release publication metadata or official URL could not be validated.")
	var assets: Variant = release.get("assets")
	if not assets is Array or assets.size() > 128:
		return _answer("error","Release asset list is missing or exceeds the local limit.")
	var note: Variant = release.get("body")
	if note != null and not note is String: return _answer("error","Release notes were not text.")
	var wanted := expected_asset(edition,platform,arch)
	var matches: Array[Dictionary] = []
	for item: Variant in assets:
		if not item is Dictionary or not item.get("name") is String:
			return _answer("error","An asset record was malformed.")
		if not wanted.is_empty() and item.name == wanted: matches.append(item)
	if matches.size() > 1: return _answer("error","More than one asset has this platform archive name. No update selected.")
	var base := {"tag":str(tag),"notes":_notes(note),"published_at":published}
	var ordering := compare_versions(installed,remote)
	if ordering >= 0:
		return base.merged(_answer("current","GitHub reports the same stable version." if ordering == 0 else "This build is newer than GitHub's latest public stable release. No downgrade is offered."))
	if edition == EDITION_3D:
		return base.merged(_answer("no_asset","A newer stable release exists, but no compatible 3D release asset is defined. This is metadata only; no update archive is offered."))
	if matches.is_empty():
		return base.merged(_answer("no_asset","A newer stable release exists, but no matching published Godot 2D archive was found for this platform and architecture."))
	var match_asset: Dictionary = matches[0]
	var expected_url := RELEASES + "/download/" + str(tag) + "/" + wanted
	if match_asset.get("state") != "uploaded" or match_asset.get("browser_download_url") != expected_url or not _size_valid(match_asset.get("size")):
		return base.merged(_answer("no_asset","The expected archive is not an uploaded asset with a valid official download URL and size. Nothing is offered."))
	var digest: Variant = match_asset.get("digest")
	if digest != null and (not digest is String or not _matching("\\Asha256:[0-9a-f]{64}\\z",digest)):
		return base.merged(_answer("no_asset","The release reports a malformed archive digest. Nothing is offered."))
	# Metadata only: no download URL is returned to callers, and no file was fetched or hashed.
	return base.merged({"state":"available","message":"A newer stable release has matching archive metadata. The archive has not been downloaded, verified or installed.",
		"asset":wanted,"bytes":int(match_asset.size),"digest":digest if digest != null else ""})

## Keep the request construction independently testable without contacting a server.
static func configured_request() -> HTTPRequest:
	var http := HTTPRequest.new()
	http.max_redirects = 0
	http.timeout = HTTP_TIMEOUT
	http.body_size_limit = MAX_BODY
	http.accept_gzip = false
	http.use_threads = true
	http.set_tls_options(TLSOptions.client())
	return http

func check(local: String, platform: String, arch: String, edition: String = EDITION) -> void:
	if waiting: return
	if version_parts(local).is_empty() or local.begins_with("v"):
		outcome = _answer("error","This build has no supported stable version number. No request was sent.")
		changed.emit()
		return
	var http := configured_request()
	add_child(http)
	_epoch += 1
	var ticket := _epoch
	http.request_completed.connect(_complete.bind(ticket,local,platform,arch,edition),CONNECT_ONE_SHOT)
	_http = http
	waiting = true
	outcome = _answer("checking","Checking only the official public GitHub release endpoint…")
	var err := http.request(ENDPOINT,PackedStringArray(HEADERS),HTTPClient.METHOD_GET)
	if err != OK:
		http.queue_free()
		_http = null
		waiting = false
		outcome = _answer("error","Could not start the official update request.")
	changed.emit()

func cancel() -> void:
	if not waiting: return
	_epoch += 1
	_http.cancel_request()
	_http.queue_free()
	_http = null
	waiting = false
	outcome = _answer("cancelled","Update check cancelled. No archive was downloaded.")
	changed.emit()

func _complete(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray,
		ticket: int, local: String, platform: String, arch: String, edition: String) -> void:
	if ticket != _epoch or _http == null: return
	_http.queue_free()
	_http = null
	waiting = false
	outcome = decode(result,code,body,local,platform,arch,edition)
	changed.emit()

func _exit_tree() -> void:
	# No late signal or render when the scene/application itself is being closed.
	_epoch += 1
	if is_instance_valid(_http):
		_http.cancel_request()
	_http = null
	waiting = false
