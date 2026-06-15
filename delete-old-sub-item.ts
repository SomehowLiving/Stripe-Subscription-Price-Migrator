import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string);

// ❗ Replace this with the item you want to remove
const ITEM_TO_DELETE = "si_TYewgTgnoytB9p"; // example: old item

async function run() {
  const deleted = await stripe.subscriptionItems.del(ITEM_TO_DELETE);
  console.log("Deleted:", deleted);
}

run();