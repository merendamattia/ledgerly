import { expect, test } from "bun:test";
import { Children, createElement, type ReactElement } from "react";

type El = ReactElement<{ className: string; "aria-label"?: string }>;
import { TransactionContentLayout } from "./transaction-content-layout";

test("keeps sidebar widgets after movements when no period summary is active", () => {
  const layout = TransactionContentLayout({
    summary: null,
    summaryLabel: "Activity insights",
    sidebar: createElement("span", null, "sidebar"),
    movements: createElement("span", null, "movements"),
  });
  const children = Children.toArray((layout.props as { children: El[] }).children) as El[];
  const [movements, sidebar] = children;

  expect(children.map((child) => child.type)).toEqual(["div", "aside"]);
  expect(sidebar.type).toBe("aside");
  expect(movements.props.className).toContain("lg:col-start-1");
  expect(sidebar.props.className).toContain("lg:col-start-10");
  expect(sidebar.props.className).toContain("lg:sticky lg:top-4");
});

test("emits Activity insights before movements in DOM order", () => {
  const layout = TransactionContentLayout({
    summary: createElement("span", null, "summary"),
    summaryLabel: "Activity insights",
    sidebar: createElement("span", null, "sidebar"),
    movements: createElement("span", null, "movements"),
  });
  const children = Children.toArray((layout.props as { children: El[] }).children) as El[];
  const [summary, movements, sidebar] = children;

  expect(children.map((child) => child.type)).toEqual(["section", "div", "aside"]);
  expect(summary.type).toBe("section");
  expect(summary.props["aria-label"]).toBe("Activity insights");
  expect(sidebar.type).toBe("aside");
  expect(summary.props.className).toContain("lg:col-span-12");
  expect(summary.props.className).toContain("lg:col-start-1");
  expect(movements.props.className).toContain("lg:col-start-1");
  expect(movements.props.className).toContain("lg:col-span-9");
  expect(movements.props.className).toContain("lg:row-start-2");
  expect(sidebar.props.className).toContain("lg:row-start-2");
  expect(sidebar.props.className).toContain("lg:sticky lg:top-4");
});
