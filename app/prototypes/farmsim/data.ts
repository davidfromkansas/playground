/** Where the live farm runs (Modal, workspace davidfromkansas). See server/modal_app.py. */
export const FARM_URL = "https://davidfromkansas--robofarm-one-farm.us-east.modal.run";

/** The phone edition: same robots and physics, lighter meshes and textures. */
export const PHONE_FARM_URL = "https://davidfromkansas--robofarm-one-farm-lite.us-east.modal.run";

/** What a visitor can watch, in the order the crop moves through the dome. */
export const STAGES = [
  { name: "Seed", what: "A gantry fills, dibbles, sows and covers trays" },
  { name: "Propagate", what: "A robot carts trays to the nursery, where they are misted and sprout" },
  { name: "Grow", what: "Shuttles shelve seedling trays in six-tier racks" },
  { name: "Care and harvest", what: "Arms prune, pollinate and pick ripe fruit" },
  { name: "Pack and ship", what: "Belts, graders and humanoids pack and dispatch crates" },
] as const;
