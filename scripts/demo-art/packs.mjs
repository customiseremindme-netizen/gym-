/**
 * How each demo product is packed and what lies in front of the pack.
 *   type    the container the 3D scene builds (see render_packs.py)
 *   accent  the colour of what's inside (used on the label and for the heap)
 *   line    a short fact printed on the label
 *   heap    what is piled in front of the pack: [shape, colours…]
 *   liquid  the colour of a see-through filling
 */
export const PACKS = {
  "seeraga-samba-rice": { type: "pouch", accent: "#F3EBD3", line: "Short aromatic grain", heap: ["rice", "#F0E6CC", "#E9DCBB"] },
  "brown-basmati-rice": { type: "pouch", accent: "#B98C55", line: "Bran left on", heap: ["longrice", "#C19A66", "#B0864F"] },
  "palakkad-matta-rice": { type: "pouch", accent: "#A9553D", line: "Parboiled", heap: ["rice", "#B2664B", "#C98F76"] },
  "foxtail-millet": { type: "pouch", accent: "#E9C252", line: "Hulled", heap: ["millet", "#E8C566", "#DDB44B"] },
  "little-millet": { type: "pouch", accent: "#EDE4CE", line: "Hulled", heap: ["millet", "#E6DDC4", "#D9CDAE"] },
  "ragi-flour": { type: "pouch", accent: "#8C5B4A", line: "Stone ground", heap: ["powder", "#A47B6B"] },
  "stone-ground-atta": { type: "pouch", accent: "#E3C393", line: "Bran and germ in", heap: ["powder", "#E6CDA6"] },

  "unpolished-toor-dal": { type: "pouch", accent: "#E9A52F", line: "Unpolished", heap: ["split", "#E6A63C", "#D9942B"] },
  "yellow-moong-dal": { type: "pouch", accent: "#F2D35B", line: "Husked and split", heap: ["split", "#F0D468", "#E7C650"] },
  "whole-green-gram": { type: "pouch", accent: "#6C8A35", line: "Sprouts overnight", heap: ["round", "#72893A", "#5F7A2F"] },
  "white-urad-dal": { type: "pouch", accent: "#F4EFE1", line: "For soft idlis", heap: ["round", "#EFE8D6", "#E5DBC2"] },
  "kabuli-chana": { type: "pouch", accent: "#E4C492", line: "Large, whole", heap: ["chana", "#E3C596", "#D9B782"] },
  "red-kidney-beans": { type: "pouch", accent: "#7B1F22", line: "Soak overnight", heap: ["bean", "#7A2024", "#8D2A2B"] },

  "lakadong-turmeric-powder": { type: "pouch", accent: "#EF9A10", line: "Single origin", heap: ["powder", "#E88C0C"] },
  "byadgi-chilli-powder": { type: "pouch", accent: "#A8140B", line: "More colour than heat", heap: ["powder", "#B0180E"] },
  "coriander-powder": { type: "pouch", accent: "#A98A4E", line: "Roasted, coarse", heap: ["powder", "#A88A53"] },
  "black-pepper": { type: "jar", accent: "#2A2320", line: "Bold berries", heap: ["round", "#2C2421", "#40332C"], fill: "#2B2420" },
  "cumin-seeds": { type: "jar", accent: "#8C6A3C", line: "Twice cleaned", heap: ["cumin", "#8E6C3F", "#7A5A32"], fill: "#86663B" },
  "green-cardamom": { type: "jar", accent: "#8FA65A", line: "Unbleached pods", heap: ["pod", "#94A862", "#83984F"], fill: "#8BA058" },
  "true-cinnamon-sticks": { type: "jar", accent: "#9A5A2C", line: "Thin quills", heap: ["stick", "#A0622F", "#8E5226"], fill: "#99602F" },
  "sambar-powder": { type: "pouch", accent: "#C2622A", line: "Roasted one by one", heap: ["powder", "#B9602C"] },
  "garam-masala": { type: "pouch", accent: "#7A4A2A", line: "Ten whole spices", heap: ["powder", "#7C4E2F"] },

  "cold-pressed-groundnut-oil": { type: "bottle", accent: "#DDA13C", line: "Wood pressed", liquid: "#E8A92A", heap: ["peanut", "#D9A878", "#C98F5E"] },
  "cold-pressed-coconut-oil": { type: "bottle", accent: "#FFFFFF", line: "Sun-dried copra", liquid: "#F6F1DC", clear: true },
  "cold-pressed-sesame-oil": { type: "bottle", accent: "#B87326", line: "Wood pressed", liquid: "#C47A16", heap: ["sesame", "#EADDBD", "#DCCBA2"] },
  "kachi-ghani-mustard-oil": { type: "bottle", accent: "#E0B010", line: "First cold press", liquid: "#DDA80C", heap: ["mustard", "#D9A92C", "#C99518"] },
  "cow-ghee": { type: "jar", accent: "#F6D774", line: "Churned from curd", fill: "#F3D583" },

  "wild-forest-honey": { type: "jar", accent: "#C06A10", line: "Raw, strained once", liquid: "#C96F0E" },
  "jaggery-powder": { type: "pouch", accent: "#B77430", line: "Pours like sugar", heap: ["powder", "#BC7C3B"] },
  "palm-jaggery": { type: "pouch", accent: "#4A2A18", line: "Palmyra sap", heap: ["block", "#53301B", "#472716"] },
  "raw-cane-sugar": { type: "pouch", accent: "#E8C995", line: "Unbleached", heap: ["sugar", "#E9CB98", "#DFBD84"] },

  "raw-almonds": { type: "pouch", accent: "#9C5B2E", line: "Skin on", heap: ["almond", "#A6693C", "#935528"] },
  "whole-cashews": { type: "pouch", accent: "#F1E2C2", line: "W240 grade", heap: ["cashew", "#EFE0BF", "#E6D3AC"] },
  "black-raisins": { type: "pouch", accent: "#2D1C2A", line: "No sugar, no oil", heap: ["raisin", "#2E1D2A", "#3D2633"] },
  "soft-dates": { type: "carton", accent: "#6A3418", line: "Stone in", heap: ["date", "#6B361B", "#7D4524"] },
  "chia-seeds": { type: "pouch", accent: "#4B4A4C", line: "Clean and dry", heap: ["sesame", "#4A494B", "#8D8B87"] },
  "pumpkin-seeds": { type: "pouch", accent: "#7C9148", line: "Shelled, raw", heap: ["pepita", "#7E9450", "#6C823F"] },

  "rolled-oats": { type: "pouch", accent: "#E8D3A9", line: "Rolled thick", heap: ["flake", "#EAD8B4", "#DFC897"] },
  "millet-muesli": { type: "carton", accent: "#D9A45E", line: "Puffed millets and nuts", heap: ["muesli", "#E5C58F", "#A6693C", "#3D2633"] },
  "ragi-cookies": { type: "carton", accent: "#7B4A38", line: "Ragi, ghee, jaggery", heap: ["cookie", "#B07C5C"] },
  "roasted-makhana": { type: "pouch", accent: "#F5EFE0", line: "Slow roasted", heap: ["makhana", "#F4EDDC", "#EBDFC4"] },
  "crunchy-peanut-butter": { type: "jar", accent: "#B9793A", line: "Only peanuts", fill: "#B87A3F", heap: ["peanut", "#D9A878", "#C98F5E"] },
  "red-rice-aval": { type: "pouch", accent: "#B4695A", line: "Bran left on", heap: ["flake", "#C08070", "#D3A193"] },

  "nilgiri-black-tea": { type: "tin", accent: "#C9682C", line: "High grown", heap: ["tea", "#2C1D16", "#4A2F20"] },
  "tulsi-green-tea": { type: "carton", accent: "#8BAF57", line: "25 stitched bags", heap: ["tea", "#5E7038", "#7C8D4C"] },
  "peaberry-filter-coffee": { type: "pouch", accent: "#4A2A1B", line: "Medium-dark roast", heap: ["coffee", "#4B2A1A", "#3A1F13"] },
  "moringa-leaf-powder": { type: "tin", accent: "#7FA046", line: "Shade dried", heap: ["powder", "#7D9A4B"] },
  "golden-milk-mix": { type: "tin", accent: "#EBA023", line: "One spoon, one cup", heap: ["powder", "#E2981F"] },

  "neem-tulsi-soap": { type: "soap", accent: "#8FA96B", line: "Cured six weeks", bar: "#A9B98A" },
  "shikakai-hair-wash": { type: "pump", accent: "#7A4B2A", line: "Low foam", body: "#7B4A2B", cap: "#23180F" },
  "hibiscus-hair-oil": { type: "vial", accent: "#B4232F", line: "Slow heated", liquid: "#A63A16", cap: "#23180F" },
  "rose-water-mist": { type: "vial", accent: "#F7C9D3", line: "Steam distilled", liquid: "#F9CBD7", cap: "#96264A", clear: true },
  "aloe-vera-gel": { type: "tub", accent: "#A8CF7A", line: "Clear gel", body: "#EAF3DA", cap: "#96264A" },
  "clove-tooth-powder": { type: "tin", accent: "#F4EDE1", line: "Foam-free", heap: ["powder", "#E9E0D0"] },

  "soapnut-laundry-liquid": { type: "jug", accent: "#C58A3D", line: "Hand and machine", body: "#F2F4FB", cap: "#2D458A" },
  "lemon-dishwash-gel": { type: "pump", accent: "#F2DC4E", line: "Cuts grease", body: "#F4E05A", cap: "#2D458A" },
  "neem-floor-cleaner": { type: "jug", accent: "#8DB04B", line: "Two capfuls a bucket", body: "#DDE9BE", cap: "#2D458A" },
  "loban-dhoop-cones": { type: "carton", accent: "#6B5040", line: "No charcoal", heap: ["cone", "#5B4537", "#6B5040"] },

  "ragi-banana-cereal": { type: "carton", accent: "#EBC95A", line: "Two ingredients", heap: ["powder", "#C9A98F"] },
  "baby-massage-oil": { type: "vial", accent: "#FFFFFF", line: "No scent added", liquid: "#FBF6E2", cap: "#7DB5CB", clear: true },
  "gentle-baby-wash": { type: "pump", accent: "#FFFFFF", line: "Head to toe", body: "#F6FBFD", cap: "#7DB5CB" },

  "vermicompost": { type: "pouch", accent: "#2E1C12", line: "Sieved twice", heap: ["compost", "#3A2417", "#2B1A10"] },
  "kitchen-garden-seeds": { type: "carton", accent: "#8ABB42", line: "Ten vegetables", heap: ["seedmix", "#E2C178", "#6B4A2B", "#C9502F", "#EFE4C6"] },
  "neem-cake": { type: "pouch", accent: "#8A6A45", line: "Slow feed", heap: ["compost", "#83643F", "#6E5232"] },
};
