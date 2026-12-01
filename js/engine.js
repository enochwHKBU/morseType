globalThis.MorseEngine = {
  create(lex) {
    const syllables = new Set(lex.syllables);
    const prefixes = new Set();
    const prefixSyllables = new Map();
    for (const spell of lex.syllables) {
      let grown = "";
      for (const ch of spell) {
        grown += ch;
        prefixes.add(grown);
        if (!prefixSyllables.has(grown)) prefixSyllables.set(grown, []);
        prefixSyllables.get(grown).push(spell);
      }
    }

    const chars = new Map();
    for (const [spell, rows] of Object.entries(lex.chars)) {
      chars.set(spell, rows.map(([text, tone, weight]) => ({ text, tone, weight })));
    }

    const words = new Map();
    for (const [spell, rows] of Object.entries(lex.words)) {
      words.set(
        spell,
        rows.map(([text, weight, spelled, tones]) => ({
          text,
          weight,
          spells: spelled.split(" "),
          tones,
        }))
      );
    }

    const english = lex.english.map(([word, rank]) => ({ word, rank }));

    function toneAllowed(entryTone, fullSpell, wanted) {
      if (!wanted) return true;
      if (wanted <= 6) return entryTone === wanted;
      const mapped = wanted === 7 ? 1 : wanted === 8 ? 3 : 6;
      return entryTone === mapped && /[ptk]$/.test(fullSpell);
    }

    function segmentLetters(letters) {
      const limit = letters.length;
      const beam = Array.from({ length: limit + 1 }, () => []);
      beam[0] = [[]];
      for (let index = 0; index < limit; index += 1) {
        if (!beam[index].length) continue;
        const room = Math.min(6, limit - index);
        const pieces = [];
        for (let size = room; size >= 1; size -= 1) {
          const piece = letters.slice(index, index + size);
          if (syllables.has(piece)) pieces.push(piece);
        }
        for (const piece of pieces) {
          const dest = beam[index + piece.length];
          for (const path of beam[index]) {
            if (dest.length >= 6) break;
            dest.push(path.concat(piece));
          }
        }
      }

      if (beam[limit].length) {
        return beam[limit].map((path) => path.map((spell) => ({ spell, tone: null, partial: false })));
      }

      let best = -1;
      for (let index = 0; index <= limit; index += 1) {
        if (!beam[index].length) continue;
        if (prefixes.has(letters.slice(index))) best = index;
      }
      if (best < 0) return [];
      const tail = letters.slice(best);
      return beam[best].map((path) => {
        const seq = path.map((spell) => ({ spell, tone: null, partial: false }));
        if (tail) seq.push({ spell: tail, tone: null, partial: true });
        return seq;
      });
    }

    function sequences(buffer) {
      const parts = [];
      const pattern = /([a-z]+)([1-9])?/g;
      let match = pattern.exec(buffer);
      while (match) {
        parts.push({ letters: match[1], tone: match[2] ? Number(match[2]) : null });
        match = pattern.exec(buffer);
      }
      if (!parts.length) return [];
      let acc = [[]];
      for (const part of parts) {
        let segs = segmentLetters(part.letters);
        if (part.tone) segs = segs.filter((seg) => seg.length && !seg[seg.length - 1].partial);
        if (!segs.length) return [];
        const next = [];
        for (const base of acc) {
          for (const seg of segs) {
            if (next.length >= 8) break;
            const copy = seg.map((item) => ({ ...item }));
            if (part.tone) copy[copy.length - 1].tone = part.tone;
            next.push(base.concat(copy));
          }
        }
        acc = next;
      }
      return acc;
    }

    function headsFor(item) {
      if (!item.partial) return syllables.has(item.spell) ? [item.spell] : [];
      return prefixSyllables.get(item.spell) || [];
    }

    function wordMatches(word, seq) {
      if (word.spells.length < seq.length) return false;
      for (let index = 0; index < seq.length; index += 1) {
        const query = seq[index];
        const spell = word.spells[index];
        if (query.partial ? !spell.startsWith(query.spell) : spell !== query.spell) return false;
        if (!toneAllowed(Number(word.tones[index]), spell, query.tone)) return false;
      }
      return true;
    }

    function readingOf(word) {
      const parts = [];
      for (let index = 0; index < word.spells.length; index += 1) {
        parts.push(word.spells[index] + word.tones[index]);
      }
      return parts.join(" ");
    }

    function takeBest(items, limit) {
      items.sort((a, b) => b.weight - a.weight || a.text.length - b.text.length || (a.text < b.text ? -1 : 1));
      const seen = new Set();
      const kept = [];
      for (const item of items) {
        if (seen.has(item.text)) continue;
        seen.add(item.text);
        kept.push(item);
        if (kept.length >= limit) break;
      }
      return kept;
    }

    function preferUsed(items, limit) {
      const best = takeBest(items, 80);
      const known = best.filter((item) => item.weight >= 10_000_000_000);
      if (known.length) return known.slice(0, limit);
      return best.slice(0, limit);
    }

    function chineseCandidates(buffer) {
      const seqs = sequences(buffer);
      const charItems = [];
      const exactItems = [];
      const predictItems = [];
      for (const seq of seqs) {
        if (seq.length === 1) {
          for (const spell of headsFor(seq[0])) {
            for (const entry of chars.get(spell) || []) {
              if (!toneAllowed(entry.tone, spell, seq[0].tone)) continue;
              charItems.push({
                text: entry.text,
                reading: spell + String(entry.tone),
                weight: entry.weight,
                kind: "zh",
                cover: "char",
              });
            }
          }
        }

        const matched = [];
        for (const head of headsFor(seq[0])) {
          for (const word of words.get(head) || []) {
            if (!wordMatches(word, seq)) continue;
            const exact = !seq[seq.length - 1].partial && word.spells.length === seq.length;
            matched.push({
              text: word.text,
              reading: readingOf(word),
              weight: word.weight,
              kind: "zh",
              cover: exact ? "exact" : "predict",
            });
          }
        }

        for (const item of matched) {
          if (item.text.length > 8) continue;
          (item.cover === "exact" ? exactItems : predictItems).push(item);
        }
      }
      const exact = takeBest(exactItems, 8);
      const ranked = preferUsed(charItems, 8).concat(exact, takeBest(predictItems, 6));
      if (!exact.length) {
        const complete = seqs.filter((seq) => seq.length > 1 && seq.every((item) => !item.partial));
        complete.sort((a, b) => a.length - b.length);
        if (complete[0]) {
          const made = compose(complete[0]);
          if (made) ranked.unshift(made);
        }
      }
      return ranked;
    }

    function compose(seq) {
      let text = "";
      let reading = "";
      for (const item of seq) {
        const choices = (chars.get(item.spell) || []).filter((entry) => toneAllowed(entry.tone, item.spell, item.tone));
        if (!choices.length) return null;
        text += choices[0].text;
        reading += (reading ? " " : "") + item.spell + String(choices[0].tone);
      }
      return { text, reading, weight: -1, kind: "zh", cover: "exact" };
    }

    function lowerBound(prefix) {
      let low = 0;
      let high = english.length;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (english[mid].word < prefix) low = mid + 1;
        else high = mid;
      }
      return low;
    }

    function englishCandidates(letters) {
      if (!letters) return [];
      const found = [];
      for (let index = lowerBound(letters); index < english.length; index += 1) {
        const item = english[index];
        if (!item.word.startsWith(letters)) break;
        found.push(item);
      }
      found.sort((a, b) => a.rank - b.rank || (a.word < b.word ? -1 : 1));
      const list = [];
      const exact = found.find((item) => item.word === letters);
      if (exact) list.push({ text: exact.word, reading: "", kind: "en", cover: "exact", rank: exact.rank });
      else list.push({ text: letters, reading: "", kind: "en", cover: "spell", rank: 999999 });
      for (const item of found) {
        if (item.word === letters) continue;
        list.push({ text: item.word, reading: "", kind: "en", cover: "predict", rank: item.rank });
        if (list.length >= 7) break;
      }
      return list;
    }

    function dedupe(list) {
      const seen = new Set();
      const kept = [];
      for (const item of list) {
        if (!item) continue;
        const key = item.kind + ":" + item.text;
        if (seen.has(key)) continue;
        seen.add(key);
        kept.push(item);
      }
      return kept;
    }

    function suggest(buffer, forceChinese) {
      const clean = String(buffer || "").toLowerCase().replace(/[^a-z1-9]/g, "");
      const locked = !!forceChinese || /[1-9]/.test(clean);
      const letters = clean.replace(/[0-9]/g, "");
      const chinese = clean ? chineseCandidates(clean) : [];
      const englishList = locked ? [] : englishCandidates(letters);
      const exactWords = chinese.filter((item) => item.cover === "exact");
      const glyphs = chinese.filter((item) => item.cover === "char");
      const predictions = chinese.filter((item) => item.cover === "predict");
      const literal = englishList.find((item) => item.cover === "spell" || item.cover === "exact");
      const completions = englishList.filter((item) => item.cover === "predict");
      const zh = exactWords.concat(glyphs).slice(0, 8);
      const pred = predictions.slice(0, 6);
      const orderedEnglish = [];
      const weakExact = literal && literal.cover === "exact" && (literal.rank > 2000 || (literal.text.length === 1 && literal.rank > 40));
      if ((weakExact || (literal && literal.cover === "spell")) && completions.length) {
        orderedEnglish.push(completions[0], literal);
        for (const item of completions.slice(1)) {
          if (orderedEnglish.length >= 6) break;
          orderedEnglish.push(item);
        }
      } else if (literal) {
        orderedEnglish.push(literal);
        for (const item of completions) {
          if (orderedEnglish.length >= 6) break;
          orderedEnglish.push(item);
        }
      }
      const en = orderedEnglish;
      const spelledSyllable = glyphs.some((item) => item.reading.slice(0, -1) === letters);
      const commonWord = literal && literal.cover === "exact" && literal.rank <= 250;
      let candidates;
      if (locked) candidates = exactWords.concat(glyphs, pred);
      else if (exactWords.length) candidates = exactWords.concat(glyphs, en, pred);
      else if (!spelledSyllable || commonWord) candidates = en.concat(glyphs.slice(0, 4), pred.slice(0, 3));
      else candidates = glyphs.concat(en, pred);
      candidates = dedupe(candidates).filter(Boolean).slice(0, 24);
      return { candidates, index: 0, locked, letters, clean };
    }

    return { suggest, toneAllowed };
  },
};
