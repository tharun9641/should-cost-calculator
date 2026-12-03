// Material named in the file text. First match wins, so specific grades come before generic words.
const MATERIAL_WORDS = [
  ['Stainless steel', /stainless|\bSS\s?-?(?:30[1-4]|316|410|430)L?\b|\bSUS\s?\d{3}|\b(?:304|316)L\b/i],
  ['Titanium', /titanium|\bTi-?6Al|\bTi\s?Gr(?:ade)?\s?\d/i],
  ['Brass / copper', /brass|bronze|copper|\bCuZn|\bC(?:110|260|360)\d{0,2}\b/i],
  ['Aluminium', /alumin(?:i)?um|\b(?:AL|AA)\s?-?(?:[1-7]\d{3})\b|\b(?:5052|5083|6061|6063|6082|7075)(?:-[HT]\d+)?\b/i],
  ['Plastic', /plastic|polycarbonate|polypropylene|polyethylene|nylon|acetal|delrin|acrylic|\b(?:ABS|PMMA|POM|HDPE|PETG|PVC|PA6{1,2})\b/],
  ['Steel', /steel|\bCRCA\b|\bHRCA\b|galvani[sz]ed|\b(?:S235|S275|S355|A36|SPCC|DC0[1-4]|EN\s?\d{1,2}[A-Z]?|1018|1020|1045)\b|\bMS\b/i],
];
export const detectMaterial = text => MATERIAL_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;

