/**
 * Starter words for a new store: pages, policies, questions, recipes and
 * journal posts. Words like {{store_name}} are filled in from Settings when a
 * page is shown (see src/lib/cms/tokens.ts).
 */

export type SeedPage = {
  kind: "page" | "policy" | "post" | "recipe";
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  cover?: { url: string; alt: string };
  tags?: string[];
  /** Policies are drafts the owner must read before launch. */
  review?: boolean;
  recipe?: { serves: number; prep: number; cook: number; ingredients: [string, string?][]; steps: string[]; tip?: string };
  /** Days before the store was set up, so the list has an order. */
  age?: number;
};

export const POLICIES: SeedPage[] = [
  {
    kind: "policy",
    slug: "shipping-policy",
    title: "Shipping policy",
    excerpt: "Where we deliver, what it costs and how long it takes.",
    review: true,
    body: `## Where we deliver

Type your PIN code at the top of any page or at checkout. You will see at once whether we deliver to you, what it costs and roughly how long it takes.

Fresh vegetables, fruit and greens go only to areas we can reach by the next day. If one of them is in your basket and your address is too far, checkout tells you which item to remove.

## What it costs

The delivery charge depends on your area and is shown before you pay. Many areas have free delivery above a certain basket value. The basket shows how close you are.

## When it arrives

- **Packed goods** leave us within 1 to 2 working days. The time to your door depends on the courier and is shown at checkout.
- **Fresh items** come on the day and in the time slot you pick at checkout, where slots are offered.

We send you an email when your order ships, with the courier's name and tracking number. You can also look it up on the [Track order](/track-order) page.

## If nobody is home

The courier usually tries again or calls the number on the order. Fresh items can't wait, so please pick a slot when someone is in.

## Damaged parcels

Take a photo of the parcel before you open it and tell us within {{fresh_window}}. See the [Returns policy](/policies/returns-policy).

Questions? Write to {{store_email}} or call {{store_phone}}.`,
  },
  {
    kind: "policy",
    slug: "returns-policy",
    title: "Returns and refunds",
    excerpt: "What to do when something isn't right.",
    review: true,
    body: `## Tell us in time

- **Fresh vegetables, fruit and greens:** within {{fresh_window}} of delivery.
- **Everything else:** within {{returns_window}} of delivery.

## What we put right

We replace the item or refund you when it arrives damaged or leaking, is the wrong product or pack, is missing, is past its best-before date, or isn't of the quality you should expect.

For hygiene reasons we can't take back food or personal care that has been opened because of a change of mind.

## How to ask

1. Open your order (from your account, or with [Track order](/track-order)) and choose **Return or report a problem**.
2. Pick the items, tell us what went wrong and say whether you'd like a replacement or a refund.
3. We reply by email, normally within 2 working days. Keep the pack until then. We may ask for a photo of the item and its batch number.

If we need the item back, we arrange the pickup.

## Refunds

- **Paid online:** the money goes back to the card, bank account or UPI ID you paid with.
- **Cash on delivery or paid to our UPI ID:** we ask for your UPI ID or bank details and send it there.
- **Gift cards:** the amount goes back onto the card.

We send approved refunds within 5 to 7 working days. Banks can take a few days more to show the money.

Questions? Write to {{store_email}} or call {{store_phone}}.`,
  },
  {
    kind: "policy",
    slug: "cancellation-policy",
    title: "Cancellation policy",
    excerpt: "How to cancel an order, and when we may have to.",
    review: true,
    body: `## If you change your mind

Write to {{store_email}} or call {{store_phone}} with your order number as soon as you can. We can cancel any order that hasn't been handed to the courier yet. If you paid online, the full amount goes back the way it came.

Once an order has shipped it can't be cancelled, but the [Returns policy](/policies/returns-policy) still applies.

## If we have to cancel

Sometimes an item turns out to be sold out or not good enough to send, an address can't be reached, or a payment can't be confirmed. We'll tell you and refund whatever you paid for the part we can't send.

## Unpaid orders

If an online payment isn't completed within {{hold_time}}, the order lapses and the items go back on sale. If money left your account anyway, it is refunded.`,
  },
  {
    kind: "policy",
    slug: "privacy-policy",
    title: "Privacy policy",
    excerpt: "What we know about you, why, and what you can ask us to do.",
    review: true,
    body: `This page explains what {{legal_name}} does with personal information collected through this website, in line with India's Digital Personal Data Protection Act, 2023.

## What we collect

- **When you order:** your name, address, phone number, email and what you bought.
- **When you open an account:** the same, plus your saved addresses and wishlist.
- **When you pay:** the payment company handles your card, bank or UPI details. We only see that the payment went through and which method was used.
- **When you write to us:** your message and contact details.
- **When you browse:** which pages are visited and from what kind of device, counted without your name. If statistics tools such as Google Analytics are switched on, they use cookies as described in their own policies.

## Why

To deliver your order, answer you, send order updates, prevent fraud and keep the records the law asks for. We send news and offers only if you say yes, and every such email has an unsubscribe link.

## Who sees it

Companies that help us run the store: couriers, payment companies, and the providers of our website, email and messages. We don't sell personal information.

## How long

Order records are kept for as long as tax and accounting rules require. The rest is deleted when it's no longer needed.

## Your choices

You can see and change your details in your account. You can also ask us for a copy, a correction or deletion, or withdraw your consent, by writing to {{store_email}}.

## Grievance officer

**Add the name of your grievance officer here**, {{legal_name}}, {{store_address}}. Email: {{store_email}}.`,
  },
  {
    kind: "policy",
    slug: "terms",
    title: "Terms of service",
    excerpt: "The agreement between you and us when you shop here.",
    review: true,
    body: `By using this website or placing an order you agree to these terms. The seller is {{legal_name}}, {{store_address}}.

## Products

We describe products as accurately as we can. Fresh items vary in size, colour and shape, and pack designs can change. Ingredients and allergens are listed on each product page and on the pack. Please read the pack before eating, above all if you have an allergy.

## Prices

Prices are in Indian rupees and include taxes unless we say otherwise. If we find an obvious mistake in a price after you order, we ask you before going ahead.

## Orders

Your order is a request to buy. It is accepted when payment is confirmed or, for cash on delivery, when we confirm the order. We may refuse or limit an order, for example if stock has run out or if we suspect misuse. Anything you paid is refunded.

## Payment

You can pay with the methods shown at checkout. Online payments are handled by a payment company under its own terms.

## Delivery, returns and cancellation

See the [Shipping policy](/policies/shipping-policy), [Returns policy](/policies/returns-policy) and [Cancellation policy](/policies/cancellation-policy).

## Your account

Keep your password to yourself. You are responsible for what is done with your account. Tell us if you think someone else is using it.

## Reviews

Reviews must be your own honest experience. We may leave out reviews that are abusive, unlawful or not about the product.

## Law

Indian law applies. **Add the city whose courts have jurisdiction.**

## Contact

{{legal_name}}, {{store_address}}. Email {{store_email}}, phone {{store_phone}}.`,
  },
];

export const PAGES: SeedPage[] = [
  {
    kind: "page",
    slug: "about",
    title: "About us",
    excerpt: "One organic shop for the whole house.",
    cover: { url: "/demo/scenes/fields-aerial.webp", alt: "A patchwork of green and yellow fields seen from above" },
    body: `{{store_name}} sells the things a household runs through every month, all organic, in one place. Vegetables and fruit. Rice, millets, dals and flours. Spices, oils and ghee. Then the shelves people usually buy elsewhere: soap, hair oil, laundry liquid, baby care, even compost and seeds.

## Why one shop

Buying organic often means five shops and five delivery charges. We'd rather you order once.

## What we tell you about each product

- **What's in it.** The full ingredient list, in the order it's on the pack.
- **Where it's from,** when we know it. When we don't, we leave it out.
- **Which batch you'll get,** with the date it was packed and its best-before date.
- **What it costs per 100 g,** so a big pack and a small pack can be compared.

## Small packs on purpose

Ground spices fade, cold-pressed oil turns and flour goes stale. Most of our packs hold about what a family of four uses in a month.

*This is a starting text. Tell your own story here: who you are, how you began and who grows what you sell.*`,
  },
];

export const RECIPES: SeedPage[] = [
  {
    kind: "recipe",
    slug: "lemon-rice",
    title: "Lemon rice",
    excerpt: "Ten minutes, if the rice is already cooked. Better the next morning.",
    cover: { url: "/demo/recipes/lemon-rice.webp", alt: "Lemon rice with peanuts and curry leaves in a steel plate" },
    tags: ["Lunch", "Quick"],
    age: 2,
    body: "The trick is to take the pan off the heat before the lemon goes in. Boiled lemon juice turns bitter.",
    recipe: {
      serves: 3,
      prep: 5,
      cook: 10,
      ingredients: [
        ["2 cups cooked rice, cooled", "seeraga-samba-rice"],
        ["2 tablespoons groundnut oil", "cold-pressed-groundnut-oil"],
        ["1 teaspoon mustard seeds"],
        ["2 teaspoons urad dal", "white-urad-dal"],
        ["3 tablespoons raw peanuts"],
        ["2 green chillies, slit"],
        ["A few curry leaves"],
        ["1/4 teaspoon turmeric", "lakadong-turmeric-powder"],
        ["Juice of 1 large lemon", "juicing-lemons"],
        ["Salt to taste"],
      ],
      steps: [
        "Spread the cooked rice on a plate so the grains cool and separate.",
        "Heat the oil. Add the mustard seeds and wait until they pop, then add the urad dal and peanuts. Fry until both turn golden.",
        "Add the green chillies and curry leaves. Stir for 20 seconds.",
        "Turn off the heat. Stir in the turmeric, salt and lemon juice.",
        "Fold in the rice gently until every grain is yellow. Taste, and add more lemon if it needs it.",
      ],
      tip: "Leave it covered for 15 minutes before eating. The rice takes up the lemon.",
    },
  },
  {
    kind: "recipe",
    slug: "small-onion-sambar",
    title: "Small onion sambar",
    excerpt: "The everyday sambar, with whole small onions that turn sweet in the pot.",
    cover: { url: "/demo/recipes/sambar.webp", alt: "Sambar with small onions in a brass bowl" },
    tags: ["Lunch", "South Indian"],
    age: 5,
    body: "Peel the onions the night before and the rest takes half an hour.",
    recipe: {
      serves: 4,
      prep: 15,
      cook: 30,
      ingredients: [
        ["3/4 cup toor dal", "unpolished-toor-dal"],
        ["20 small onions, peeled", "small-onions"],
        ["2 tomatoes, chopped", "country-tomatoes"],
        ["1 carrot, in thick rounds", "hill-carrots"],
        ["2 tablespoons sambar powder", "sambar-powder"],
        ["1/4 teaspoon turmeric", "lakadong-turmeric-powder"],
        ["A small lemon-sized ball of tamarind, soaked in warm water"],
        ["1 tablespoon sesame oil", "cold-pressed-sesame-oil"],
        ["1 teaspoon mustard seeds"],
        ["1/2 teaspoon cumin seeds", "cumin-seeds"],
        ["A few curry leaves and coriander leaves"],
        ["Salt to taste"],
      ],
      steps: [
        "Pressure-cook the dal with the turmeric and 2 cups of water until soft. Mash it.",
        "Heat the sesame oil in a pot. Pop the mustard and cumin seeds, then fry the small onions and curry leaves until the onions soften at the edges.",
        "Add the tomatoes and carrot. Cook until the tomatoes fall apart.",
        "Stir in the sambar powder, then the tamarind water and 1 cup of water. Simmer 12 minutes, until the raw smell goes.",
        "Add the mashed dal and salt. Simmer 5 more minutes. Finish with coriander leaves.",
      ],
      tip: "Too thick after an hour? Dals keep drinking. Loosen it with hot water, not cold.",
    },
  },
  {
    kind: "recipe",
    slug: "foxtail-millet-pongal",
    title: "Foxtail millet pongal",
    excerpt: "Pepper, ghee and a millet that cooks as soft as rice.",
    cover: { url: "/demo/recipes/millet-pongal.webp", alt: "Millet pongal topped with cashews and pepper" },
    tags: ["Breakfast", "Millets"],
    age: 9,
    body: "A good first millet dish, because nothing about it feels like a compromise.",
    recipe: {
      serves: 3,
      prep: 10,
      cook: 20,
      ingredients: [
        ["1/2 cup foxtail millet", "foxtail-millet"],
        ["1/4 cup yellow moong dal", "yellow-moong-dal"],
        ["2 tablespoons ghee", "cow-ghee"],
        ["1 teaspoon black pepper, half crushed", "black-pepper"],
        ["1 teaspoon cumin seeds", "cumin-seeds"],
        ["10 cashews, split", "whole-cashews"],
        ["1 inch of ginger, chopped fine"],
        ["A few curry leaves"],
        ["Salt to taste"],
      ],
      steps: [
        "Dry-roast the moong dal in a cooker until it smells nutty. Add the millet and rinse both twice.",
        "Add 3 cups of water and salt. Pressure-cook for 4 whistles.",
        "Heat the ghee in a small pan. Fry the cashews until golden, then add the pepper, cumin, ginger and curry leaves.",
        "Pour it over the pongal and mash gently. Loosen with hot water if it stiffens.",
      ],
      tip: "Eat it hot. Like every pongal, it sets as it cools.",
    },
  },
  {
    kind: "recipe",
    slug: "ragi-porridge",
    title: "Ragi porridge with banana and dates",
    excerpt: "No sugar needed: the fruit does the work.",
    cover: { url: "/demo/recipes/ragi-porridge.webp", alt: "Dark ragi porridge with banana slices" },
    tags: ["Breakfast", "Kids", "Millets"],
    age: 14,
    body: "Mix the flour with cold water first. Hot water makes lumps that no whisk can save.",
    recipe: {
      serves: 2,
      prep: 5,
      cook: 8,
      ingredients: [
        ["4 tablespoons ragi flour", "ragi-flour"],
        ["1 cup water"],
        ["1 cup milk, or coconut milk"],
        ["4 soft dates, chopped", "soft-dates"],
        ["1 elaichi banana, sliced", "elaichi-bananas"],
        ["A pinch of cardamom", "green-cardamom"],
        ["1 teaspoon chia seeds", "chia-seeds"],
      ],
      steps: [
        "Whisk the ragi flour into the cold water until smooth.",
        "Put it on a low flame and stir without stopping for 5 minutes. It will turn dark and glossy.",
        "Add the milk, dates and cardamom. Cook 2 more minutes.",
        "Pour into bowls. Top with the banana and chia seeds.",
      ],
      tip: "For a cold morning drink, thin it with buttermilk and salt instead of milk and dates.",
    },
  },
  {
    kind: "recipe",
    slug: "slow-rajma",
    title: "Slow rajma",
    excerpt: "Soak at night, forget it on the stove, eat it on Sunday.",
    cover: { url: "/demo/recipes/rajma.webp", alt: "Rajma curry with rice" },
    tags: ["Lunch", "North Indian"],
    age: 20,
    body: "Rajma is easy but it can't be hurried. Undercooked kidney beans upset the stomach, so cook them until they crush between two fingers.",
    recipe: {
      serves: 4,
      prep: 15,
      cook: 60,
      ingredients: [
        ["1 cup red kidney beans, soaked overnight", "red-kidney-beans"],
        ["2 onions, chopped fine"],
        ["3 tomatoes, puréed", "country-tomatoes"],
        ["1 tablespoon ginger and garlic, crushed"],
        ["2 teaspoons coriander powder", "coriander-powder"],
        ["1 teaspoon chilli powder", "byadgi-chilli-powder"],
        ["1 teaspoon garam masala", "garam-masala"],
        ["1 teaspoon cumin seeds", "cumin-seeds"],
        ["2 tablespoons mustard oil or ghee", "kachi-ghani-mustard-oil"],
        ["Salt to taste"],
      ],
      steps: [
        "Throw away the soaking water. Pressure-cook the beans in fresh water with salt until completely soft, about 25 minutes.",
        "Heat the oil, add the cumin seeds, then the onions. Take them to a deep brown. This is where the colour comes from.",
        "Add the ginger and garlic, then the tomatoes and ground spices. Cook until the oil shows at the sides.",
        "Add the beans with their cooking water. Simmer 20 minutes on a low flame, crushing a few beans to thicken it.",
        "Finish with the garam masala. Rest it for 10 minutes.",
      ],
      tip: "Tastes better the next day, so make double.",
    },
  },
  {
    kind: "recipe",
    slug: "golden-milk",
    title: "Golden milk",
    excerpt: "Turmeric, pepper and warm milk before bed.",
    cover: { url: "/demo/recipes/golden-milk.webp", alt: "A steel tumbler of yellow turmeric milk" },
    tags: ["Drinks", "Quick"],
    age: 27,
    body: "Every grandmother has her own version. This is the plain one.",
    recipe: {
      serves: 1,
      prep: 1,
      cook: 5,
      ingredients: [
        ["1 cup milk, or almond milk"],
        ["1/4 teaspoon turmeric", "lakadong-turmeric-powder"],
        ["A pinch of crushed black pepper", "black-pepper"],
        ["A small piece of cinnamon", "true-cinnamon-sticks"],
        ["1 teaspoon palm jaggery", "palm-jaggery"],
      ],
      steps: [
        "Warm the milk with the turmeric, pepper and cinnamon on a low flame for 5 minutes. Don't let it boil over.",
        "Take it off the heat and stir in the jaggery. Added earlier, it can split the milk.",
        "Strain into a tumbler and drink it hot.",
      ],
      tip: "In a hurry, one spoon of our golden milk mix does the same job.",
    },
  },
];

export const POSTS: SeedPage[] = [
  {
    kind: "post",
    slug: "how-to-read-an-organic-label",
    title: "How to read an organic label in India",
    excerpt: "Three logos matter. Here is what each one means and who stands behind it.",
    cover: { url: "/demo/scenes/testing-table.webp", alt: "Glass jars of grain and seeds on a testing table" },
    tags: ["Guides"],
    age: 6,
    body: `The word "organic" on the front of a pack is easy to print. These marks are harder to get.

## Jaivik Bharat

This is the mark of India's food authority, FSSAI, for organic food sold in the country. It tells you the food was certified under one of the two systems below.

## India Organic (NPOP)

NPOP is the national programme run by the commerce ministry. An independent certification body inspects the farm and the packing unit every year. The pack names that body, so you know who to ask.

## PGS-India

PGS stands for Participatory Guarantee System. Groups of small farmers check one another's fields, under rules set by the agriculture ministry. It costs far less, so it suits small growers. There are two marks: **PGS-India Green** for land that is still changing over, and **PGS-India Organic** once the change is complete.

## What to check on the pack

1. A certification mark, not only the word "organic".
2. The certificate or registration number.
3. The FSSAI licence number, which every packed food must have.
4. The batch number and the packing date.

Soap, laundry liquid and compost aren't food, so the food marks don't apply to them. Look at the ingredient list instead.`,
  },
  {
    kind: "post",
    slug: "storing-grain-in-a-humid-kitchen",
    title: "Keeping grain and dal through a humid month",
    excerpt: "Unpolished grain has no chemicals to protect it. It needs a little help from you.",
    cover: { url: "/demo/recipes/millet-pongal.webp", alt: "A bowl of cooked millet" },
    tags: ["Kitchen"],
    age: 13,
    body: `Weevils arrive with the rains. A few habits keep them out.

## Buy less, more often

A month's worth is plenty. The longer grain sits, the more likely something hatches in it.

## Sun it, then cool it

Spread rice, millets and dal on a cloth in strong sun for two or three hours. Let them cool completely before you close the jar. Warm grain in a shut jar sweats, and damp is the real enemy.

## Use tight jars

Steel or glass with a good lid. Fill them to the top, because insects need air.

## Add a few leaves

Dried neem leaves or a couple of bay leaves in the jar are an old answer. So are dry red chillies in a jar of dal.

## Use the freezer

If you have the room, freeze new flour and millets for four days before storing them. It kills eggs you can't see.

## If you find weevils anyway

Sieve the grain, sun it and use it soon. It's a nuisance and not a danger.`,
  },
  {
    kind: "post",
    slug: "what-unpolished-dal-means",
    title: "What \"unpolished\" dal means",
    excerpt: "Shiny dal isn't fresher dal. It has been polished to look that way.",
    cover: { url: "/demo/recipes/sambar.webp", alt: "A bowl of sambar made with toor dal" },
    tags: ["Guides"],
    age: 21,
    body: `Put a spoon of supermarket toor dal beside a spoon of unpolished. One gleams. The other looks dusty, with uneven colour and the odd fleck of husk.

## Where the shine comes from

After splitting, dal can be tumbled with water, oil or a soft stone powder until it shines. It looks tidy on the shelf and costs a little of the outer layer.

## What you notice at home

- Unpolished dal clouds the washing water less with powder and more with bits of husk.
- It takes a few minutes longer to cook.
- It thickens a sambar better.

## Cooking it

Soak it for 20 to 30 minutes and it cooks in about the same time as any other dal. Wash it in two or three changes of water, gently.`,
  },
];

export const FAQS: { q: string; a: string; category: string; home?: boolean }[] = [
  { q: "Do you deliver to my area?", a: "Type your PIN code at the top of the page. You'll see the delivery charge, the usual time and whether fresh items can reach you.", category: "Delivery", home: true },
  { q: "When will my order arrive?", a: "Packed goods leave us in 1 to 2 working days, then it depends on the courier. Fresh items come in the day and time slot you choose at checkout.", category: "Delivery", home: true },
  { q: "Why can't I add vegetables for my PIN code?", a: "Fresh items go only where we can reach by the next day. The rest of the shop delivers much further.", category: "Delivery" },
  { q: "How do I pay?", a: "Checkout shows every way to pay that is open for your order. Cash on delivery is there for most areas.", category: "Orders and payment", home: true },
  { q: "Can I change or cancel an order?", a: "Yes, until it's handed to the courier. Write to us or call with your order number. See the [Cancellation policy](/policies/cancellation-policy).", category: "Orders and payment" },
  { q: "How do I use a gift card?", a: "Type its number in the gift card box at checkout. If something is left on it, it stays there for next time. You can [check a balance here](/gift-cards).", category: "Orders and payment" },
  { q: "Something arrived damaged. What now?", a: "Open your order and choose **Return or report a problem**. Report fresh items within {{fresh_window}} and everything else within {{returns_window}}.", category: "Returns", home: true },
  { q: "How do I know what I'm buying is organic?", a: "Certified products show the certificate's name and number on their page. We don't show a certificate until we hold it. Our guide explains [what the marks mean](/journal/how-to-read-an-organic-label).", category: "Products", home: true },
  { q: "Why do the vegetables look uneven?", a: "They weren't graded to match. Size and shape vary on the plant, and a scar on a tomato doesn't change the rasam.", category: "Products" },
  { q: "Where do I find the best-before date?", a: "On the product page, next to the batch you'll receive, and on the pack itself.", category: "Products" },
  { q: "Do you sell in bulk?", a: "Yes, to shops, restaurants and offices. Tell us what you need on the [wholesale page](/wholesale).", category: "Wholesale" },
];
