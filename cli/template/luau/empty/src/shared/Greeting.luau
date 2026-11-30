local Greeting = {}

function Greeting.hello(who: string): string
	return `Hello from {who}!`
end

return Greeting
