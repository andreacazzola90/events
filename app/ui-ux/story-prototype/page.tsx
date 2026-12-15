import { notFound } from "next/navigation";
import StoryPrototype from "./story-prototype";

export default function StoryPrototypePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <StoryPrototype />;
}
