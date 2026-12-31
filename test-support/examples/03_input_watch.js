Shelly.addStatusHandler(function (event) {
  if (event.component === "input:0" && typeof event.delta.state === "boolean") {
    console.log("input:0.state", event.delta.state);
  }
});
