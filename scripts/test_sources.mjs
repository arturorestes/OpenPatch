async function testWikidata() {
  const q = `
    SELECT ?item ?itemLabel ?dob ?img WHERE {
      ?item wdt:P54 wd:Q8682 .
      ?item wdt:P569 ?dob .
      OPTIONAL { ?item wdt:P18 ?img . }
      FILTER(YEAR(?dob) >= 1995)
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en,pt,es". }
    } LIMIT 10
  `;
  const url = "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q);
  const res = await fetch(url, {
    headers: { "User-Agent": "FootSimRealDBBuilder/1.0 (personal use)" }
  });
  console.log("Wikidata status:", res.status);
  const data = await res.json();
  for (const b of data.results.bindings) {
    console.log(" ", b.itemLabel.value, "|", b.dob.value.slice(0, 10), "|", b.img ? b.img.value.split("/").pop() : "no_img");
  }
}

testWikidata().catch(console.error);
