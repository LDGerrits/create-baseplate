(if $event == "pull_request" then . else del(.engine) end)
| all(.[]; .result == "success" or .result == "skipped")
