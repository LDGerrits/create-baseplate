--!strict
-- `mise run test --profile` copies this beside an end-to-end test, to run the test's server without its
-- client: r-engine profiles only the client of a pair.
local test: { Server: ((any) -> ())? } = (require :: any)(script:GetChildren()[1])

return function(Context: any)
	task.delay(0.1, Context.Join, { identity = { userId = 1, name = "Tester" } })
	local server = test.Server
	if server ~= nil then
		server(Context)
	end
	print("@done")
end
