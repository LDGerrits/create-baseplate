// The last step of `mise run check`: records the files it passed on, so the stop hook doesn't run
// the check again until something changes.
import path from "node:path";
import { CHECK_RECORD, stateId, writeRecord } from "../hooks/fingerprint.ts";

const root = path.resolve(import.meta.dirname, "../..");
const id = stateId(root, "files");
if (id !== undefined) writeRecord(root, CHECK_RECORD, id);
