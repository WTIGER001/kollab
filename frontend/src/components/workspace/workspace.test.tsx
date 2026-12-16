import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, it, expect, vi } from "vitest";
import { CompareImport } from "../import/CompareImport";
import { Assets } from "./Assets";
import { Collection } from "./Collection";
import { Presentation } from "./Presentation";
import { Workbook } from "./Workbook";
import { evaluator, readBook, writeBook, column } from "./calculations";
import { richExcerpt } from "./richExcerpt";
import { DiagramFiles } from "./Diagram";
import { convertGliffy } from "./gliffy";
import { combine, pivot, matches } from "./tableMath";
import { csv } from "./download";
import { request } from "../../services/api";
import { ConversionResults } from "../import/ConversionResults";
vi.mock("../../services/api", () => ({
  request: vi.fn(),
  API_BASE_URL: "",
  getApiToken: () => null,
}));

describe("Workbook", () => {
  const sheets = [
    {
      name: "Input",
      rows: [
        ["1", "2"],
        ["3", "4"],
      ],
    },
    {
      name: "Calc",
      rows: [
        ["=SUM(Input!A1:B2)", "=Input!B1*3", "=A1+B1", "=AVERAGE(Input!A1:B2)"],
        ["=A2", "=5/0", "=HYPERLINK(1)", "=missing!B5"],
      ],
    },
  ];
  it("evaluates typed ranges, rejects cycles and limits formula execution", () => {
    const cell = evaluator(sheets);
    expect(column(26)).toBe("AA");
    expect(
      sheets[1].rows.map((row, i) => row.map((_, j) => cell(sheets[1], i, j))),
    ).toEqual([
      ["10", "6", "16", "2.5"],
      ["#CYCLE!", "#DIV/0!", "#UNSUPPORTED!", "#REF!"],
    ]);
  });
  it("preserves formulas and sheet order in XLSX", async () => {
    const buf = await writeBook([
      { ...sheets[0], lists: { A1: ["1", "2"] } },
      sheets[1],
    ]);
    const file = { size: buf.byteLength, arrayBuffer: async () => buf } as File;
    const imported = await readBook(file);
    expect(imported[0].lists?.A1).toEqual(["1", "2"]);
    expect(imported[1].rows[0][0]).toBe("=SUM(Input!A1:B2)");
    expect(evaluator(imported)(imported[1], 0, 2)).toBe("16");
  });
  it("edits a cell and exposes a new sheet", () => {
    const save = vi.fn();
    render(<Workbook sheets={sheets} editing save={save} />);
    fireEvent.change(screen.getByLabelText("A1"), { target: { value: "7" } });
    expect(save.mock.calls[0][0][0].rows[0][0]).toBe("7");
    fireEvent.click(screen.getByText("+ Sheet"));
    expect(save.mock.calls[1][0]).toHaveLength(3);
  });
});
it("uses a scoped preview report and filters blocked macros", () => {
  render(
    <ConversionResults
      report={{
        instances: [
          {
            id: "1",
            name: "scriptrunner",
            outcome: "blocked",
            requirement: "S5",
            sourcePath: "x",
          },
          {
            id: "2",
            name: "expand",
            outcome: "editable",
            requirement: "A2",
            sourcePath: "x",
          },
        ],
      }}
    />,
  );
  fireEvent.change(screen.getByRole("combobox"), {
    target: { value: "blocked" },
  });
  expect(screen.queryByText("expand")).toBeNull();
  expect(screen.getByText("S5")).toBeVisible();
});
it("maps simple Gliffy labels and connector endpoints without running markup", () => {
  const result = convertGliffy(
    JSON.stringify({
      stage: {
        objects: [
          {
            id: 1,
            uid: "rectangle",
            graphic: { Text: { html: "<b>One</b>" } },
          },
          { id: 2, uid: "circle" },
          {
            id: 3,
            graphic: { Type: "Line" },
            constraints: {
              startConstraint: { startPositionConstraint: { nodeId: 1 } },
              endConstraint: { endPositionConstraint: { nodeId: 2 } },
            },
          },
        ],
      },
    }),
  );
  expect(result.issues).toEqual([]);
  expect(result.xml).toContain('value="One"');
  expect(result.xml).toContain('source="g1"');
  expect(result.xml).toContain('target="g2"');
  expect(() => convertGliffy("{}")).toThrow();
});
it("filters by date and aggregates a grouped numeric view", () => {
  expect(matches("2026-03-03", { op: "at least", value: "2026-01-01" })).toBe(
    true,
  );
  expect(matches("5", { op: "at most", value: "2" })).toBe(false);
  expect(
    pivot(
      [
        ["A", "2"],
        ["A", "4"],
        ["B", "0"],
      ],
      0,
      1,
      "average",
    ),
  ).toEqual([
    { name: "A", value: 3 },
    { name: "B", value: 0 },
  ]);
  expect(csv([["=2+2", 'one"two']])).toContain("'=2+2");
});
it("does not execute nested includes or display duplicate source IDs", () => {
  const excerpt = {
    type: "excerpt",
    attrs: { excerptId: "policy" },
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Approved", marks: [{ type: "bold" }] },
        ],
      },
      { type: "macroBlock", attrs: { type: "excerpt-include" } },
    ],
  };
  const { rerender } = render(
    <>{richExcerpt(JSON.stringify({ content: [excerpt] }), "policy")}</>,
  );
  expect(screen.getByText("Approved").tagName).toBe("STRONG");
  expect(screen.getByText(/Open source/)).toBeVisible();
  rerender(
    <>
      {richExcerpt(JSON.stringify({ content: [excerpt, excerpt] }), "policy")}
    </>,
  );
  expect(screen.getByText(/Duplicate/)).toBeVisible();
});
it.each(["", window.location.origin])(
  "routes page buttons inside the workspace with origin '%s'",
  async (origin) => {
    const path = "/teams/kollab/p/features/docs/poll";
    render(
      <MemoryRouter>
        <aside>Workspace sidebar</aside>
        <Routes>
          <Route
            path="/"
            element={
              <Presentation
                type="aura-action"
                editing={false}
                config={{
                  title: "Next · Poll",
                  url: origin + path,
                  icon: "arrow-right",
                }}
                update={vi.fn()}
              />
            }
          />
          <Route path={path} element={<h1>Poll example</h1>} />
        </Routes>
      </MemoryRouter>,
    );
    const sidebar = screen.getByRole("complementary");
    fireEvent.click(screen.getByRole("link", { name: "Next · Poll" }));
    expect(
      await screen.findByRole("heading", { name: "Poll example" }),
    ).toBeVisible();
    expect(screen.getByRole("complementary")).toBe(sidebar);
  },
);
it("retains a regular page link outside the workspace router", () => {
  const url = "/teams/kollab/p/proj_abc-12/docs/example-1";
  render(
    <Presentation
      type="aura-action"
      config={{ url, title: "Next · Poll", icon: "arrow-right" }}
      editing={false}
      update={vi.fn()}
    />,
  );
  const link = screen.getByRole("link", { name: "Next · Poll" });
  expect(link).toHaveAttribute("href", url);
  expect(link).not.toHaveAttribute("target");
  expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});
it.each([
  "data:text/plain,Hello",
  "//other.example/path",
  "/api/documents",
  "/teams/../docs/page",
])("rejects an unsupported action URL %s", (url) => {
  render(
    <Presentation
      type="aura-action"
      config={{ url }}
      editing={false}
      update={vi.fn()}
    />,
  );
  expect(screen.queryByRole("link")).toBeNull();
});
it("submits a poll to its own document and handles a repeated request", async () => {
  const base = {
    manager: false,
    schema: {
      version: 1,
      title: "Vote time",
      kind: "poll",
      fields: [
        {
          id: "a",
          kind: "multiple",
          choices: ["Apple", "Pear"],
          label: "Choose",
        },
      ],
    },
    records: [],
  };
  vi.mocked(request)
    .mockResolvedValueOnce(base)
    .mockRejectedValueOnce(Error("Offline"))
    .mockResolvedValueOnce({ ...base, submitted: true });
  render(
    <Collection documentId="p" blockId="one" kind="poll" editing={false} />,
  );
  fireEvent.click(await screen.findByText("Apple"));
  fireEvent.click(screen.getByRole("button", { name: "Vote" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
  fireEvent.click(screen.getByRole("button", { name: "Vote" }));
  expect(await screen.findByText("Response saved")).toBeVisible();
  const calls = vi.mocked(request).mock.calls;
  expect(calls[1][0]).toBe("/api/documents/p/blocks/one");
  expect(calls[1][1]?.body).toEqual(calls[2][1]?.body);
});

it("joins duplicate keys, keeps unmatched rows and rejects mismatched appends", () => {
  const a = { columns: ["Key"], ids: ["k"], rows: [["a"], ["b"]] };
  const b = {
    columns: ["Key", "Value"],
    ids: ["key", "v"],
    rows: [
      ["a", "1"],
      ["a", "2"],
    ],
  };
  expect(combine(a, b, "join").rows).toEqual([
    ["a", "1"],
    ["a", "2"],
    ["b", ""],
  ]);
  expect(() => combine(a, b, "append")).toThrow(/matching headings/);
  expect(combine(a, a, "append").rows).toHaveLength(4);
});

it("reuses a drawing through an excerpt and persists its selected page", () => {
  const raw = JSON.stringify({
    type: "excerpt",
    attrs: { excerptId: "diagram" },
    content: [
      {
        type: "macroBlock",
        attrs: {
          type: "drawio",
          config: {
            xml:
              "<mxfile>" +
              ["Alpha", "Beta"]
                .map(
                  (title) =>
                    '<diagram id="' +
                    title +
                    '" name="' +
                    title +
                    '"><mxGraphModel><root><mxCell vertex="1" id="a" value="' +
                    title +
                    ' shape"/></root></mxGraphModel></diagram>',
                )
                .join("") +
              "</mxfile>",
          },
        },
      },
    ],
  });
  const save = vi.fn();
  render(<>{richExcerpt(raw, "diagram", { save })}</>);
  fireEvent.change(screen.getByLabelText("Drawing page"), {
    target: { value: "Beta" },
  });
  expect(screen.queryByText("Alpha shape", { selector: "text" })).toBeNull();
  expect(screen.getByText("Beta shape", { selector: "text" })).toBeVisible();
  fireEvent.click(screen.getByText("Use this view"));
  expect(save).toHaveBeenCalledWith({ page: "Beta", layer: "" });
});

it("resolves formulas in an included range without displaying surrounding cells", () => {
  const raw = JSON.stringify({
    type: "excerpt",
    attrs: { excerptId: "totals" },
    content: [
      {
        type: "macroBlock",
        attrs: {
          type: "workbook",
          config: {
            sheets: [{ name: "Data", rows: [["9", "=A1*2", "Outside"]] }],
          },
        },
      },
    ],
  });
  render(
    <>
      {richExcerpt(raw, "totals", { range: { sheet: "Data", cells: "B1" } })}
    </>,
  );
  expect(screen.getByText("18")).toBeVisible();
  expect(screen.queryByText("Outside")).toBeNull();
});
it("submits independent rows of a rating matrix", async () => {
  const form = {
    schema: {
      version: 1,
      kind: "survey",
      title: "Ratings",
      fields: ["One", "Two"].map((id) => ({ kind: "rating", id, label: id })),
    },
    records: [],
  };
  vi.mocked(request)
    .mockResolvedValueOnce(form)
    .mockResolvedValueOnce({ ...form, submitted: true });
  render(
    <Collection documentId="d" blockId="s" kind="survey" editing={false} />,
  );
  fireEvent.click(await screen.findByLabelText("One 5"));
  fireEvent.click(screen.getByLabelText("Two 2"));
  fireEvent.click(screen.getByText("Submit response"));
  expect(await screen.findByText("Response saved")).toBeVisible();
  const args = vi.mocked(request).mock.calls.at(-1)!;
  expect(JSON.parse(String(args[1]?.body)).values).toEqual({
    One: ["5"],
    Two: ["2"],
  });
});

it("compares a previous report locally and submits only its archive digest", async () => {
  const select = vi.fn();
  const digest = "e".repeat(64);
  const old = {
    sourceSaved: true,
    archiveSha256: digest,
    pages: [
      {
        title: "Original",
        sourcePath: "a",
        fingerprint: "same",
        destinationId: "target",
      },
      { title: "Removed", sourcePath: "b" },
    ],
  };
  render(
    <CompareImport
      pages={[
        { title: "Original", sourcePath: "a", fingerprint: "same" },
        { title: "New page", sourcePath: "c", fingerprint: "new" },
      ]}
      onSelect={select}
      disabled={false}
    />,
  );
  fireEvent.change(screen.getByLabelText(/Compare a previous/), {
    target: { files: [{ size: 100, text: async () => JSON.stringify(old) }] },
  });
  expect(await screen.findByText(/Original · Reuse/)).toBeVisible();
  expect(screen.getByText(/New page · New/)).toBeVisible();
  expect(screen.getByText(/Removed · Absent/)).toBeVisible();
  expect(select).toHaveBeenLastCalledWith(digest);
  fireEvent.click(screen.getByText("Clear comparison"));
  expect(select).toHaveBeenLastCalledWith(undefined);
});
it("clears old Assets results when the authorized view becomes unavailable", async () => {
  vi.mocked(request)
    .mockResolvedValueOnce([
      { key: "LAB-1", label: "Studio", type: "Room", values: {} },
    ])
    .mockRejectedValueOnce(Error("unavailable"));
  render(
    <Assets documentId="page" name="lab" editing={false} save={vi.fn()} />,
  );
  expect(await screen.findByText("Studio")).toBeVisible();
  fireEvent.click(screen.getByText("Refresh"));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText("Studio")).toBeNull();
  expect(screen.queryByText("Download page")).toBeNull();
});

it("uses stable join IDs after either key moves and reports removed keys", () => {
  const a = {
    ids: ["a", "id"],
    columns: ["Name", "ID"],
    rows: [
      ["First", "1"],
      ["Other", "2"],
    ],
  };
  const b = {
    ids: ["b", "match"],
    columns: ["Company", "Staff"],
    rows: [
      ["Alpha", "1"],
      ["Beta", "1"],
    ],
  };
  expect(combine(a, b, "join", "id", "match").rows).toEqual([
    ["First", "1", "Alpha"],
    ["First", "1", "Beta"],
    ["Other", "2", ""],
  ]);
  expect(() => combine(a, b, "join", "stale", "match")).toThrow(/join column/);
  expect(
    pivot(
      [
        ["x", "5"],
        ["x", "1"],
      ],
      0,
      1,
      "min",
    )[0].value,
  ).toBe(1);
  expect(
    pivot(
      [
        ["x", "5"],
        ["x", "1"],
      ],
      0,
      1,
      "max",
    )[0].value,
  ).toBe(5);
});
it("supports absolute references, counts text and rounds ties away from zero", () => {
  const s = {
    name: "S",
    rows: [
      ["-1.25", "text", ""],
      ["=ABS($A$1)", "=ROUND(A$1,1)", "=COUNTA($A1:$C$1)"],
    ],
  };
  const cell = evaluator([s]);
  expect([0, 1, 2].map((col) => cell(s, 1, col))).toEqual([
    "1.25",
    "-1.3",
    "2",
  ]);
});
it("keeps group offsets, layers and safe links with conversion warnings", () => {
  const data = convertGliffy(
    JSON.stringify({
      stage: {
        layers: [{ id: 4, name: "Lane" }],
        objects: [
          {
            id: 1,
            uid: "group",
            layerId: 4,
            x: 10,
            y: 20,
            children: [
              {
                id: 2,
                x: 5,
                y: 5,
                uid: "circle",
                links: [{ url: "https://example.org" }],
              },
              { id: 3, uid: "diamond", links: [{ href: "javascript:unsafe" }] },
            ],
          },
        ],
      },
    }),
  );
  expect(data.xml).toContain('x="15"');
  expect(data.xml).toContain('y="25"');
  expect(data.xml).toContain('parent="layer0"');
  expect(data.xml).toContain('link="https://example.org/"');
  expect(data.xml).not.toContain("javascript");
  expect(data.issues).toHaveLength(2);
});
it("renders a month from the visible form records", async () => {
  vi.mocked(request).mockResolvedValueOnce({
    manager: false,
    schema: {
      version: 1,
      kind: "form",
      title: "Bookings",
      fields: [
        { id: "reason", label: "Booking", kind: "text" },
        { id: "day", label: "Arrival", kind: "date" },
      ],
    },
    records: [
      {
        id: "a",
        status: "review",
        values: { reason: ["East"], day: ["2026-01-15"] },
      },
      { id: "b", status: "pending", values: { reason: ["West"] } },
    ],
  });
  render(
    <Collection kind="form" documentId="doc" blockId="form" editing={false} />,
  );
  fireEvent.change(await screen.findByLabelText("View"), {
    target: { value: "calendar:day" },
  });
  expect(screen.getByText(/1 scheduled · 1 unscheduled/)).toBeVisible();
  expect(screen.getByText("January 2026")).toBeVisible();
});

it("offers only the submitter's other requests and displays version totals for managers", async () => {
  const schema = {
    version: 2,
    kind: "form",
    title: "Bookings",
    repeat: true,
    fields: [
      { id: "name", label: "Booking", kind: "text" },
      { id: "ref", label: "Prior request", kind: "related" },
    ],
  };
  vi.mocked(request).mockResolvedValueOnce({
    manager: true,
    eligible: true,
    schema,
    history: [{ ...schema, title: "Earlier", version: 1 }],
    records: [
      {
        id: "one",
        version: 1,
        status: "pending",
        mine: true,
        values: { name: ["Mine"] },
      },
      {
        id: "two",
        version: 2,
        status: "approved",
        values: { name: ["Other"] },
      },
    ],
  });
  render(
    <Collection kind="form" documentId="doc" blockId="form" editing={false} />,
  );
  const picker = await screen.findByRole("combobox", { name: "Prior request" });
  expect(picker).toHaveTextContent("Mine");
  expect(picker).not.toHaveTextContent("Other");
  expect(
    screen.getByText(/Version 1 · Earlier · 1 submitted/),
  ).toBeInTheDocument();
});

it("requires review and keeps conversion warnings with the original drawing", () => {
  const save = vi.fn();
  const source = JSON.stringify({
    stage: { objects: [{ id: 42, uid: "special", width: 20, height: 10 }] },
  });
  const { rerender } = render(
    <DiagramFiles source={source} gliffy editing save={save} />,
  );
  fireEvent.click(screen.getByText("Review conversion"));
  const accept = screen.getByText("Use reviewed drawing");
  expect(accept).toBeDisabled();
  fireEvent.click(screen.getByLabelText("I reviewed the conversion warnings"));
  fireEvent.click(accept);
  expect(save).toHaveBeenCalledWith(
    expect.stringContaining("mxGraphModel"),
    source,
    ["Approximate shape 42"],
  );
  rerender(
    <DiagramFiles
      source={source}
      gliffy={false}
      editing={false}
      save={save}
      conversionIssues={save.mock.calls[0][2]}
    />,
  );
  expect(screen.getByText("Original conversion warnings (1)")).toBeVisible();
});

it.each([
  ["poll", "Next workshop"],
  ["survey", "Workshop feedback"],
  ["form", "Practice room requests"],
])(
  "previews %s workshop settings without writing any records",
  async (kind, title) => {
    const req = vi.mocked(request);
    req.mockClear();
    req.mockResolvedValueOnce({
      manager: true,
      schema: { version: 0 },
      records: [],
    });
    render(
      <Collection
        kind={kind}
        documentId="workshop"
        blockId={kind}
        editing
        workshopExample
      />,
    );
    expect(await screen.findByDisplayValue(title)).toBeInTheDocument();
    expect(req).toHaveBeenCalledTimes(1);
    expect(req.mock.calls[0][1]?.method).not.toBe("POST");
    if (kind === "form")
      expect(screen.getByDisplayValue("Earlier request")).toBeInTheDocument();
    if (kind === "poll")
      expect(screen.getByLabelText(/Wait until closing/)).toBeChecked();
  },
);
