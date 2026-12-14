const RoomConfig = require("../models/RoomConfig");

const DEFAULT_SECTIONS = ["A", "B"];

async function allowedSections() {
  const cfg = await RoomConfig.findOne().select("sections").lean();
  return cfg && cfg.sections && cfg.sections.length ? cfg.sections : DEFAULT_SECTIONS;
}

/** Returns the uppercase section if it is configured, otherwise null. */
async function checkSection(section) {
  const value = String(section || "").trim().toUpperCase();
  return (await allowedSections()).includes(value) ? value : null;
}

module.exports = { allowedSections, checkSection, DEFAULT_SECTIONS };
