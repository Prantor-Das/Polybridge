import bridge, { python } from "../../../packages/sdk/src/index.ts";

async function main() {
  const numpy = await python.import("numpy");
  const arr = await numpy.array([1, 2, 3, 4, 5]);
  const mean = await numpy.mean(arr);
  console.log("numpy.mean:", mean);

  const pandas = await python.import("pandas");
  const df = await pandas.DataFrame({ x: [1, 2, 3], y: [4, 5, 6] });
  const head = await df.head();
  console.log("pandas.head:", await head.to_string());

  await bridge.stop();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
