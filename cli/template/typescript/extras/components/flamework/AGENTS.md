## Components

Flamework Components (`@flamework/components`) attach behaviour to tagged instances: `SpinnerComponent` spins each part tagged `Spinner`. A component is a class with `@Component({ tag })`, extending `BaseComponent<Attributes, InstanceType>`; name its file `<name>-component.ts`, in `server/` or `client/`, and the entry scripts start it; clean up in `destroy()`. Tag instances in Studio, as `world/Workspace/Spinner.rbxm` does; `tests/e2e/spinner.luau` checks the spinner turns.
