import { app } from 'electron'
import { join } from 'path'
import Database from 'better-sqlite3'
import { migrate } from './persistence/db'
import { makeDao } from './persistence/sessionsDao'

let _db: Database.Database | null = null
let _dao: ReturnType<typeof makeDao> | null = null

export function getDao(): ReturnType<typeof makeDao> {
  if (!_dao) {
    _db = new Database(join(app.getPath('userData'), 'vigil.db'))
    migrate(_db)
    _dao = makeDao(_db)
  }
  return _dao
}
