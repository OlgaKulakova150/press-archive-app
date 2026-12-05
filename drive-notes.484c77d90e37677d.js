// The journal contains reader edits only. Device preferences and pending AI requests stay local.
(() => {
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const byId = items => Object.fromEntries((items ?? []).map(item => [item.id, item]));
  const safe = key => typeof key === 'string' && !['__proto__', 'prototype', 'constructor'].includes(key);
  function encode(state) {
    const references = {};
    for (const ref of state.references ?? []) {
      if (safe(ref.id)) references[ref.id] = { ...ref, followUps: byId(ref.followUps) };
    }
    const taxonomy = {};
    for (const [id, labels] of Object.entries(state.taxonomy ?? {})) {
      if (safe(id)) taxonomy[id] = Object.fromEntries(Object.entries(labels).filter(([name]) =>
        ['tags','categories'].includes(name)).map(([name, values]) => [name, Object.fromEntries(values.map(v => [v, true]))]));
    }
    const marks = {favorite:state.marks?.favorite ?? {}, read:state.marks?.read ?? {}};
    const bookmarks = {auto:state.bookmarks?.auto ?? {}, manual:state.bookmarks?.manual ?? {}};
    return structuredClone({ references, taxonomy, marks, bookmarks, articleComments: Object.fromEntries(
      Object.entries(state.articleComments ?? {}).filter(([, ref]) => ref?.id).map(([id, ref]) => [id, ref.id])) });
  }
  function decode(model) {
    const references = Object.values(model.references).filter(ref => ref.id && typeof ref.body === 'string')
      .map(ref => ({ ...ref, followUps: Object.values(ref.followUps ?? {}), aliases: ref.aliases ?? [], links: ref.links ?? {} }));
    const refs = byId(references);
    return { references, marks:model.marks, bookmarks:model.bookmarks, taxonomy: Object.fromEntries(Object.entries(model.taxonomy).map(([id, labels]) =>
      [id, Object.fromEntries(Object.entries(labels).map(([name, values]) => [name, Object.keys(values)]))])),
      articleComments: Object.fromEntries(Object.entries(model.articleComments).filter(([,id]) => refs[id]).map(([key,id]) => [key, refs[id]])) };
  }
  function diff(before, after, path = [], changes = []) {
    if (JSON.stringify(before) === JSON.stringify(after)) return changes;
    if (path[0] === 'bookmarks' && path.length === 3) {
      if (after) changes.push({path, value:after});
      return changes;
    }
    if (object(after) && (object(before) || before === undefined) && Object.keys(after).length) {
      for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) {
        if (safe(key)) diff(before && Object.hasOwn(before,key) ? before[key] : undefined,
          Object.hasOwn(after,key) ? after[key] : undefined, [...path,key], changes);
      }
    } else if (object(after) && object(before)) {
      for (const key of Object.keys(before)) if (safe(key)) changes.push({ path: [...path,key], remove: true });
    } else changes.push(after === undefined ? {path,remove:true} : {path,value:after});
    return changes;
  }
  function merge(base, events) {
    const result = structuredClone(base);
    const unique = new Map(events.map(event => [event.id,event]));
    const ordered = [...unique.values()].sort((a,b) => a.clock-b.clock || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const event of ordered) {
      if (!Number.isSafeInteger(event.clock) || event.clock < 1 || typeof event.id !== 'string' || !Array.isArray(event.changes))
        throw new Error('Некорректная запись в журнале Drive.');
      for (const change of event.changes) {
        const path = change.path;
        if (!Array.isArray(path) || path.length < 2 || path.length > 32 || !path.every(safe) ||
            !['references','taxonomy','articleComments','marks','bookmarks'].includes(path[0])) throw new Error('Некорректное поле в журнале Drive.');
        if (path[0] === 'bookmarks') {
          const entry = change.value;
          if (path.length !== 3 || !['auto','manual'].includes(path[1]) || change.remove ||
              !entry || !safe(entry.id) || !/^[\w-]{1,180}$/.test(entry.id) || !Number.isSafeInteger(entry.at) ||
              entry.at <= 0 || (entry.cleared !== undefined && (entry.cleared !== true || path[1] !== 'manual'))) {
            throw new Error('Некорректная закладка номера.');
          }
          if (result.bookmarks?.[path[1]]?.[path[2]]?.at > entry.at) continue;
        }
        if (path[0] === 'marks' && (path.length !== 3 || !['favorite','read'].includes(path[1])
            || (!change.remove && change.value !== true))) throw new Error('Некорректная отметка статьи.');
        let parent = result;
        for (const key of path.slice(0,-1)) {
          if (!Object.hasOwn(parent,key) || !object(parent[key])) {
            if (change.remove) { parent = null; break; }
            parent[key] = {};
          }
          parent = parent[key];
        }
        if (!parent) continue;
        if (change.remove) delete parent[path.at(-1)];
        else parent[path.at(-1)] = structuredClone(change.value);
      }
    }
    return result;
  }
  function compactBookmarks(events) {
    const winners = new Map();
    for (const event of events) {
      for (const change of event.changes) {
        const key = JSON.stringify(change.path);
        const previous = winners.get(key);
        if (!previous || change.value.at > previous.change.value.at ||
            (change.value.at === previous.change.value.at && (event.clock > previous.event.clock ||
             (event.clock === previous.event.clock && event.id > previous.event.id)))) winners.set(key,{event,change});
      }
    }
    const compact = new Map();
    for (const {event,change} of winners.values()) {
      if (!compact.has(event.id)) compact.set(event.id,{id:event.id,clock:event.clock,changes:[]});
      compact.get(event.id).changes.push(change);
    }
    return [...compact.values()];
  }
  globalThis.pressArchiveNotes = {encode,decode,diff,merge,compactBookmarks};
})();
