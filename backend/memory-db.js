import { ObjectId } from 'mongodb';

const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value, (_key, item) => item instanceof ObjectId ? item.toString() : item));

function getPath(doc, path) {
  return path.split('.').reduce((value, key) => value?.[key], doc);
}

function matches(doc, query) {
  if (!query || Object.keys(query).length === 0) return true;
  for (const [key, expected] of Object.entries(query)) {
    if (key === '$or') {
      if (!expected.some((item) => matches(doc, item))) return false;
      continue;
    }
    if (key === '$and') {
      if (!expected.every((item) => matches(doc, item))) return false;
      continue;
    }
    const actual = getPath(doc, key);
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if ('$ne' in expected && actual === expected.$ne) return false;
      if ('$in' in expected && !expected.$in.includes(actual)) return false;
      if ('$exists' in expected && (actual !== undefined) !== expected.$exists) return false;
      if ('$regex' in expected) {
        const regex = new RegExp(expected.$regex, expected.$options || '');
        if (!regex.test(String(actual ?? ''))) return false;
      }
    } else if (Array.isArray(actual) ? !actual.includes(expected) : actual !== expected) {
      return false;
    }
  }
  return true;
}

function setPath(doc, path, value) {
  const keys = path.split('.');
  let target = doc;
  for (let index = 0; index < keys.length - 1; index++) {
    target[keys[index]] ??= {};
    target = target[keys[index]];
  }
  target[keys[keys.length - 1]] = value;
}

class MemoryCursor {
  constructor(docs) { this.docs = docs; }
  sort(sort) {
    const entries = Object.entries(sort);
    this.docs.sort((left, right) => {
      for (const [key, direction] of entries) {
        const a = getPath(left, key); const b = getPath(right, key);
        if (a === b) continue;
        if (typeof a === 'number' && typeof b === 'number') return direction >= 0 ? a - b : b - a;
        const av = String(a ?? ''); const bv = String(b ?? '');
        const result = av.localeCompare(bv);
        return direction >= 0 ? result : -result;
      }
      return 0;
    });
    return this;
  }
  skip(count) { this.docs = this.docs.slice(count); return this; }
  limit(count) { this.docs = this.docs.slice(0, count); return this; }
  async toArray() { return this.docs.map((doc) => clone(doc)); }
}

class MemoryCollection {
  constructor(database, name) { this.database = database; this.name = name; this.docs = database.data[name] ??= []; }
  async createIndex() { return `${this.name}_index`; }
  async insertOne(doc) {
    const copy = clone(doc) ?? {};
    copy._id ??= new ObjectId();
    this.docs.push(copy);
    return { insertedId: copy._id, acknowledged: true };
  }
  async insertMany(docs) {
    const insertedIds = docs.map((doc) => this.insertOne(doc));
    return { insertedIds: await Promise.all(insertedIds).then((values) => values.map((value) => value.insertedId)), acknowledged: true };
  }
  async findOne(query = {}, options = {}) {
    const doc = this.docs.find((item) => matches(item, query));
    if (!doc) return null;
    const copy = clone(doc);
    if (options.projection) {
      for (const [key, included] of Object.entries(options.projection)) {
        if (included === 0) delete copy[key];
      }
    }
    return copy;
  }
  find(query = {}, options = {}) {
    const docs = this.docs.filter((item) => matches(item, query)).map((doc) => {
      const copy = clone(doc);
      if (options.projection) {
        for (const [key, included] of Object.entries(options.projection)) if (included === 0) delete copy[key];
      }
      return copy;
    });
    return new MemoryCursor(docs);
  }
  async countDocuments(query = {}) { return this.docs.filter((item) => matches(item, query)).length; }
  async updateOne(query, update) {
    const doc = this.docs.find((item) => matches(item, query));
    if (!doc) return { matchedCount: 0, modifiedCount: 0, acknowledged: true };
    if (update.$set) for (const [key, value] of Object.entries(update.$set)) setPath(doc, key, clone(value));
    if (update.$setOnInsert) for (const [key, value] of Object.entries(update.$setOnInsert)) if (doc[key] === undefined) doc[key] = clone(value);
    if (update.$push) for (const [key, value] of Object.entries(update.$push)) { doc[key] ??= []; doc[key].push(clone(value)); }
    return { matchedCount: 1, modifiedCount: 1, acknowledged: true };
  }
  async updateMany(query, update) {
    const docs = this.docs.filter((item) => matches(item, query));
    for (const doc of docs) if (update.$set) for (const [key, value] of Object.entries(update.$set)) setPath(doc, key, clone(value));
    return { matchedCount: docs.length, modifiedCount: docs.length, acknowledged: true };
  }
  async findOneAndUpdate(query, update, options = {}) {
    const result = await this.updateOne(query, update);
    if (!result.matchedCount) return null;
    const doc = await this.findOne(query);
    return options.returnDocument === 'after' ? doc : doc;
  }
  async deleteOne(query) {
    const index = this.docs.findIndex((item) => matches(item, query));
    if (index === -1) return { deletedCount: 0, acknowledged: true };
    this.docs.splice(index, 1);
    return { deletedCount: 1, acknowledged: true };
  }
  async deleteMany(query) {
    const before = this.docs.length;
    this.docs = this.database.data[this.name] = this.docs.filter((item) => !matches(item, query));
    return { deletedCount: before - this.docs.length, acknowledged: true };
  }
}

export class MemoryDatabase {
  constructor() { this.data = {}; }
  collection(name) { return new MemoryCollection(this, name); }
}

export class MemoryMongoClient {
  constructor() { this.database = new MemoryDatabase(); }
  async connect() { return this; }
  db() { return this.database; }
  async close() {}
}
