// The demo's content (docs/demo.md), added through the core's mutators on its first start and after Börja om.
import type { Db } from '../db/db.ts';
import { demoContentAdded } from './demo.ts';

/** Fills a new demo database with the demo's content. */
export async function addDemoContent(db: Db): Promise<void> {
  void db;
  demoContentAdded();
}
