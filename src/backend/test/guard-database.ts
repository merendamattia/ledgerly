// Fail closed: tests write and delete rows, so they run only against a database named *ledgerly_e2e.
const url = process.env.DATABASE_URL;
const name = url ? new URL(url).pathname.slice(1) : "";
if (!name.endsWith("ledgerly_e2e")) {
  throw new Error(`Refusing to run tests against database "${name || "(unset)"}": its name must end with ledgerly_e2e`);
}
