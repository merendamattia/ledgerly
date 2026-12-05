import { expect, test } from "bun:test";
import { Children, createElement, type ReactElement } from "react";

// Reading order and landmarks only: the grid classes are a visual detail, not behaviour.
type El = ReactElement<{ "aria-label"?: string }>;
import { TransactionContentLayout } from "./transaction-content-layout";

test("keeps sidebar widgets after movements when no period summary is active", () => {
  const layout = TransactionContentLayout({
    summary: null,
    summaryLabel: "Activity insights",
    sidebar: createElement("span", null, "sidebar"),
    movements: createElement("span", null, "movements"),
  });
  const children = Children.toArray((layout.props as { children: El[] }).children) as El[];
  const [, sidebar] = children;

  expect(children.map((child) => child.type)).toEqual(["div", "aside"]);
  expect(sidebar.type).toBe("aside");
});

test("emits Activity insights before movements in DOM order", () => {
  const layout = TransactionContentLayout({
    summary: createElement("span", null, "summary"),
    summaryLabel: "Activity insights",
    sidebar: createElement("span", null, "sidebar"),
    movements: createElement("span", null, "movements"),
  });
  const children = Children.toArray((layout.props as { children: El[] }).children) as El[];
  const [summary, , sidebar] = children;

  expect(children.map((child) => child.type)).toEqual(["section", "div", "aside"]);
  expect(summary.type).toBe("section");
  expect(summary.props["aria-label"]).toBe("Activity insights");
  expect(sidebar.type).toBe("aside");
});
