// Set before any module (and any cached Intl formatter) loads, so every test sees one zone.
process.env.TZ = "America/Los_Angeles";
