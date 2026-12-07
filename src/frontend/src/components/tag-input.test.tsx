import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MovementNote } from "./tag-input";

test("the movement preview keeps the description before its distinct filter buttons", () => {
  const html = renderToStaticMarkup(
    <MovementNote note="#anticipi Biglietti del treno #viaggio #anticipi" onTagClick={() => {}} />,
  );
  expect(html).toMatch(/Biglietti del treno<\/span>.*<button.*>#anticipi<\/button>.*<button.*>#viaggio<\/button>/);
  expect(html.match(/<button /g)).toHaveLength(2);
});

test("a tag-only note has a filter button without an empty description", () => {
  const html = renderToStaticMarkup(<MovementNote note="#viaggio" onTagClick={() => {}} />);
  expect(html).toContain(">#viaggio</button>");
  expect(html).not.toContain("<span");
});
