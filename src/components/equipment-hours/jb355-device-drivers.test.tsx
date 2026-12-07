/**
 * JB355 (客户 12-07 事项 8): drivers on the device page, the two modes, standby drivers.
 *
 * 「实际测试完成司机绑定及保存后，设备清单及设备详情仍然无法查看已绑定的司机姓名及资料。」
 * 「以上操作必须能够在同一个页面完成，允许使用弹窗，无须退出页面或切换其他模块，保存后
 * 自动更新相关资料。」
 *
 * Rendered to static markup with the server's answers already in the cache
 * (the runner has no DOM); dialogs drawn inline (record-detail-test-kit).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { SiteEquipment } from "@/interfaces/contractor-ops";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import type { ProjectDriver, ProjectDrivers } from "@/services/equipment-drivers.service";

vi.mock("@/components/ui/dialog", async () =>
  (await import("@/components/shared/record-detail-test-kit")).inlineDialogModule(),
);
const auth = vi.hoisted(() => ({ manage: true }));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "user-1", company_preferences: { date_format: "DD/MM/YYYY", time_format: "24H" } },
    can: (code: string) => (code === "equipment.manage" ? auth.manage : true),
  }),
}));

const { EquipmentHoursCapture, clockWay } = await import("@/components/equipment-hours/equipment-hours-capture");
const { BindDriverDialog, DriverFormDialog, LinkShownDialog, MachineDriversPanel, StandbyListDialog, driversKey } =
  await import("@/components/equipment-hours/device-drivers");
const { TooltipProvider } = await import("@/components/ui/tooltip");

const words = zh.jb355;
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: React.ReactNode, cache: [readonly unknown[], unknown][] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  for (const [key, value] of cache) client.setQueryData(key, value);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

function machineRow(id: string, siteNo: string, name: string, qualified = true) {
  return {
    id,
    site_no: siteNo,
    code: `EQ-${siteNo}`,
    name,
    plate: "",
    supplier_name: "",
    open_since: null,
    unclosed_since: null,
    qualified,
  };
}

function machine(overrides: Partial<SiteEquipment> = {}): SiteEquipment {
  return {
    id: "m-8",
    project: "p-1",
    project_name: "PUTRA_MAS",
    code: "EQ0008",
    site_no: "EQ0008",
    name: "excauvator",
    serial_no: "",
    registration_no: "",
    supplier: null,
    supplier_name: null,
    category: null,
    category_name: null,
    description: "",
    status: "ON_SITE",
    certificate_expires_on: null,
    insurance_expires_on: null,
    is_active: true,
    movement_count: 0,
    quantity_on_site: "1",
    created_at: "2026-11-20T01:00:00Z",
    updated_at: "2026-11-20T01:00:00Z",
    bound_drivers: [
      {
        id: "d-1",
        kind: "link",
        link: "l-1",
        user: null,
        name: "ah ong",
        mode: "FIXED",
        is_standby: false,
        bound_at: "2026-12-07T02:00:00Z",
        binding: "b-1",
        cidb_no: "CIDB-1",
        company_name: "HH machinery sb",
      },
    ],
    operating_now: null,
    driver_names: ["ah ong"],
    operating_driver_name: null,
    clockable: true,
    ...overrides,
  };
}

function driver(overrides: Partial<ProjectDriver> = {}): ProjectDriver {
  return {
    id: "d-1",
    kind: "link",
    link: "l-1",
    user: null,
    name: "ah ong",
    cidb_no: "CIDB-1",
    company_name: "HH machinery sb",
    supplier: null,
    phone: "+60192469666",
    mode: "FIXED",
    is_standby: false,
    qualifications: ["挖土机"],
    is_active: true,
    link_status: "IN_USE",
    link_last6: "abc123",
    link_issued_at: null,
    link_last_used_at: null,
    machines: [],
    operating: null,
    expiry: "none",
    other_identities: [],
    ...overrides,
  };
}

const TODAY_KEY = ["equipment-hours", "today", "p-1"] as const;
const today = { date: "2026-12-07", counts: { WORKING: 0, FINISHED: 0, IDLE: 1, LEFT: 0 }, rows: [] };

describe("the words, in every language (JB355)", () => {
  const all = { zh, "zh-TW": zhTW, en, ms } as const;
  const keys = (value: unknown, prefix = ""): string[] =>
    value && typeof value === "object"
      ? Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
      : [prefix.slice(0, -1)];

  it("has the same jb355 words in the four files", () => {
    const zhKeys = keys(zh.jb355).sort();
    for (const [locale, messages] of Object.entries(all)) {
      expect(keys((messages as typeof zh).jb355).sort(), locale).toEqual(zhKeys);
    }
  });

  it("words every new refusal and audit operation in the four files, and says 你", () => {
    const codes = [
      "driver_not_qualified",
      "machine_in_use_by_regular_driver",
      "machine_in_use_by_other_driver",
      "driver_already_clocked_in",
      "clock_out_on_other_machine",
      "machine_not_on_site",
      "driver_scan_required",
      "driver_not_fixed_mode",
      "driver_mode_running",
      "driver_mode_unbinds",
      "driver_disable_running",
      "driver_disabled",
    ];
    const ops = [
      "driver_registered",
      "driver_updated",
      "driver_mode_changed",
      "driver_standby_added",
      "driver_standby_removed",
      "driver_disabled",
      "driver_enabled",
      "equipment_driver_bound",
      "equipment_driver_changed",
      "equipment_driver_unbound",
      "driver_link_sent",
    ];
    for (const [locale, messages] of Object.entries(all)) {
      const api = (messages as typeof zh).errors.api as Record<string, string>;
      const operation = (messages as typeof zh).audit.operation as Record<string, string>;
      for (const code of codes) expect(api[code], `${locale} ${code}`).toBeTruthy();
      for (const op of ops) expect(operation[op], `${locale} ${op}`).toBeTruthy();
    }
    const chinese = JSON.stringify(zh.jb355) + codes.map((code) => (zh.errors.api as Record<string, string>)[code]).join("");
    expect(chinese).not.toContain("您");
    // The standby rule in the client's own words.
    expect(zh.errors.api.machine_in_use_by_regular_driver).toContain("正式司机 {name} 还在开工");
    expect(zh.errors.api.machine_in_use_by_regular_driver).toContain("要他先收工");
  });
});

describe("the driver's phone: 固定绑定 presses his machine, the scan way scans (JB355 二、三)", () => {
  const LINK_KEY = ["equipment-hours", "machines", "driver-link", "link-token"] as const;

  it("reads the way from the link: fixed, scan or standby", () => {
    expect(clockWay("FIXED", false)).toBe("fixed");
    expect(clockWay("", false)).toBe("fixed");
    expect(clockWay(undefined, undefined)).toBe("fixed");
    expect(clockWay("SCAN", false)).toBe("scan");
    expect(clockWay("FIXED", true)).toBe("standby");
  });

  it("固定绑定 with one machine opens straight on it - photo, signature, 开工 - with no scan", () => {
    const html = render(<EquipmentHoursCapture driver={{ token: "link-token", device: "phone-1", mode: "FIXED" }} />, [
      [LINK_KEY, [machineRow("m8", "EQ0008", "excauvator")]],
    ]);
    expect(html).toContain("EQ0008 号 · excauvator");
    expect(html).toContain(zh.equipmentHours.phone.signature);
    expect(html).not.toContain(zh.equipmentHours.phone.scanBig);
  });

  it("固定绑定 with two machines shows both as buttons", () => {
    const html = render(<EquipmentHoursCapture driver={{ token: "link-token", device: "phone-1", mode: "FIXED" }} />, [
      [LINK_KEY, [machineRow("m8", "8", "挖土机"), machineRow("m9", "9", "吊车")]],
    ]);
    expect(html).toContain(words.phone.fixedHowTo);
    expect(html.match(/data-testid="hours-fixed-machine"/g)?.length).toBe(2);
    expect(html).not.toContain(zh.equipmentHours.phone.scanBig);
  });

  it("扫码操作 scans the machine he drives today and says what he may run", () => {
    const html = render(
      <EquipmentHoursCapture
        driver={{ token: "link-token", device: "phone-1", mode: "SCAN", qualifications: ["挖土机", "吊车"] }}
      />,
      [[LINK_KEY, [machineRow("m8", "8", "挖土机"), machineRow("m9", "9", "压路机", false)]]],
    );
    expect(html).toContain(words.phone.scanHowTo);
    expect(html).toContain(zh.equipmentHours.phone.scanBig);
    expect(html).toContain(zh.equipmentHours.phone.brokenQr);
    expect(html).toContain("你可以开：挖土机、吊车");
    expect(html).not.toContain('data-testid="hours-fixed-machine"');
  });

  it("a standby driver is told the regular driver clocks out first", () => {
    const html = render(
      <EquipmentHoursCapture driver={{ token: "link-token", device: "phone-1", mode: "SCAN", isStandby: true }} />,
      [[LINK_KEY, [machineRow("m8", "8", "挖土机")]]],
    );
    expect(html).toContain(words.phone.standbyHowTo);
    expect(html).toContain(zh.equipmentHours.phone.scanBig);
  });

  it("sends the scan with the photo, to the scan endpoints, also from the offline queue", () => {
    const capture = read("src/components/equipment-hours/equipment-hours-capture.tsx");
    expect(capture).toContain("...(scanWay && scannedText ? { scanned: scannedText } : {})");
    expect(capture).toMatch(/if \(scanWay && found\.qualified === false\)/);
    const service = read("src/services/driver-clock.service.ts");
    expect(service).toContain("? `${base(token)}/scan_clock_in/`");
    expect(service).toContain(": `${base(token)}/scan_clock_out/`");
    expect(service).toContain(": `${base(token)}/clock/`;");
    const queue = read("src/services/offline-sync.service.ts");
    expect(queue).toContain("...(draft.scanned ? { scanned: draft.scanned } : {})");
    expect(queue).toContain("scanned: payload.scanned");
    expect(read("src/services/equipment-hours.service.ts")).toContain('data.append("scanned", upload.scanned)');
  });

  it("the link page passes his mode and says no scan for a fixed driver", () => {
    const page = read("src/components/equipment-hours/driver-clock-link.tsx");
    expect(page).toContain('clockWay(state.mode, state.is_standby) === "fixed" ? tWay("photoHintFixed") : t("photoHint")');
    expect(page).toContain("isStandby: Boolean(state.is_standby)");
    expect(words.phone.photoHintFixed).not.toContain("二维码");
  });
});

describe("设备详情: the drivers on the machine's own page (JB355 一)", () => {
  it("shows the bound driver at once, with his mode, and every action as a pop-up", () => {
    auth.manage = true;
    const html = render(<MachineDriversPanel machine={machine()} onChanged={() => {}} />, [[TODAY_KEY, today]]);
    expect(html).toContain(words.panel.bound);
    expect(html).toContain("ah ong");
    expect(html).toContain(words.mode.FIXED);
    expect(html).toContain(words.panel.operatingNone);
    for (const action of ["bind", "register", "drivers", "standby", "link", "qr", "hours", "change", "unbind", "stop"]) {
      expect(html, action).toContain(`</svg>${(words.panel as Record<string, string>)[action]}</button>`);
    }
  });

  it("shows who runs it now and since when, and marks a standby driver", () => {
    const html = render(
      <MachineDriversPanel
        machine={machine({
          operating_now: {
            driver_id: "d-9",
            kind: "link",
            name: "Ravi",
            since: "2026-12-07T01:30:00Z",
            is_standby: true,
            mode: "SCAN",
            regular: false,
          },
          operating_driver_name: "Ravi",
        })}
        onChanged={() => {}}
      />,
      [[TODAY_KEY, today]],
    );
    expect(html).toContain("Ravi · 07/12/2026 09:30 开工");
    expect(html).toContain(words.mode.standby);
  });

  it("someone who only reads sees the drivers and no change buttons", () => {
    auth.manage = false;
    const html = render(<MachineDriversPanel machine={machine()} onChanged={() => {}} />, [[TODAY_KEY, today]]);
    auth.manage = true;
    expect(html).toContain("ah ong");
    expect(html).toContain(words.panel.viewOnly);
    // 「当前绑定司机」 contains 「绑定司机」: the button itself is looked for.
    expect(html).not.toContain(`</svg>${words.panel.bind}</button>`);
    expect(html).not.toContain(`</svg>${words.panel.unbind}</button>`);
    expect(html).toContain(words.panel.qr);
  });

  it("a machine that left the site says why nobody can be bound", () => {
    const html = render(
      <MachineDriversPanel machine={machine({ clockable: false, bound_drivers: [], driver_names: [] })} onChanged={() => {}} />,
      [[TODAY_KEY, today]],
    );
    expect(html).toContain(words.panel.notClockable);
    expect(html).not.toContain(`</svg>${words.panel.bind}</button>`);
  });

  it("is on the machine's record window, under its buttons, with the movements in a pop-up", () => {
    const lists = read("src/components/contractor-ops/office-module-lists.tsx");
    const dialog = lists.slice(lists.indexOf("export function MachineRecordDialog("), lists.indexOf("function refreshEquipment("));
    expect(dialog).toContain("<MachineDriversPanel");
    expect(dialog).toContain("void getSiteEquipmentItem(machine.id).then(onChanged)");
    expect(dialog).toContain('data-slot="machine-movements-open"');
    expect(dialog).toContain("<MachineMovements machine={machine} emptyLabel=");
    // The machine's window stays open, refreshed, after 编辑 is saved.
    expect(lists).toContain("void getSiteEquipmentItem(edited).then(setViewingMachine)");
  });

  it("设备清单 has a 司机 column: the names at once, and who runs it", () => {
    const lists = read("src/components/contractor-ops/office-module-lists.tsx");
    expect(lists).toContain('id: "drivers"');
    expect(lists).toContain("row.original.driver_names");
    expect(lists).toContain('tRoot("jb355.operatingLine", { name: running })');
    expect(words.column).toBe("司机");
  });
});

describe("the pop-ups (JB355 一、二、三)", () => {
  const drivers = (rows: ProjectDriver[]): ProjectDrivers => ({ drivers: rows, qualification_options: ["挖土机", "吊车"] });

  it("binds only a fixed-mode driver; a scan or standby driver says why not", () => {
    const html = render(
      <BindDriverDialog machine={machine({ bound_drivers: [] })} replacing={null} onClose={() => {}} onDone={() => {}} onRegister={() => {}} />,
      [[driversKey("p-1"), drivers([driver(), driver({ id: "d-2", name: "Siva", mode: "SCAN" }), driver({ id: "d-3", name: "Ravi", mode: "SCAN", is_standby: true })])]],
    );
    expect(html).toContain("ah ong");
    expect(html).toContain("Siva");
    expect(html).toContain(words.mode.standby);
    // Two of the three bind buttons are locked, with the reason beside them.
    expect(html.match(new RegExp(words.bind.notFixed, "g"))?.length).toBeGreaterThanOrEqual(2);
  });

  it("registers the five things the client named, the mode, standby, and binds here in the fixed mode", () => {
    const html = render(
      <DriverFormDialog project="p-1" machine={machine()} standby={false} editing={null} onClose={() => {}} onDone={() => {}} />,
      [[driversKey("p-1"), drivers([])]],
    );
    for (const label of [
      zh.driverClock.office.driverName,
      zh.driverClock.office.cidb,
      zh.driverClock.office.company,
      zh.driverClock.office.phone,
      words.form.qualifications,
      words.mode.FIXED,
      words.mode.SCAN,
      words.form.standby,
    ]) {
      expect(html, label).toContain(label);
    }
    expect(html).toContain("挖土机");
    expect(html).toContain("登记后马上绑定到这台设备（EQ0008 excauvator）");
  });

  it("the link is shown once, sent by WhatsApp with the message, or copied", () => {
    const html = render(
      <LinkShownDialog
        shown={{ driver: "d-1", name: "ah ong", phone: "+60192469666", url: "https://mse-trace.vercel.app/equipment-clock/tok", project: "PUTRA_MAS" }}
        onClose={() => {}}
      />,
    );
    expect(html).toContain("https://mse-trace.vercel.app/equipment-clock/tok");
    expect(html).toContain("https://wa.me/60192469666?text=");
    expect(html).toContain(encodeURIComponent("「PUTRA_MAS」"));
    expect(html).toContain(words.link.whatsapp);
    expect(html).toContain(zh.driverClock.office.copy);
  });

  it("the standby list shows the project's standby drivers and their qualifications", () => {
    const html = render(<StandbyListDialog project="p-1" onClose={() => {}} onChanged={() => {}} onRegister={() => {}} />, [
      [driversKey("p-1"), drivers([driver(), driver({ id: "d-3", name: "Ravi", mode: "SCAN", is_standby: true, qualifications: ["挖土机"] })])],
    ]);
    expect(html).toContain(words.standby.help);
    expect(html).toContain("Ravi");
    expect(html).toContain("操作资格：挖土机");
    expect(html).toContain(words.standby.add);
  });

  it("the hours page's 【设备绑定司机】 greys out a scan, standby or stopped driver with why", () => {
    const dialog = read("src/components/equipment-hours/driver-bindings.tsx");
    expect(dialog).toContain("const locked = driver.bindable === false && !ticked.includes(key);");
    expect(dialog).toContain("disabled={locked}");
    expect(dialog).toContain('tRoot("jb355.bind.notFixed")');
  });

  it("every pop-up records the link sent and refreshes after each save", () => {
    const source = read("src/components/equipment-hours/device-drivers.tsx");
    expect(source).toContain('logDriverLinkSent(shown.driver, "whatsapp")');
    expect(source).toContain('logDriverLinkSent(shown.driver, "copy")');
    expect(source).toMatch(/const saved = \(\) => \{[\s\S]*onChanged\(\);/);
    expect(source).toContain("<EquipmentQrDialog");
    expect(words.qr.fixedNote).toContain("固定绑定的设备也要打印这个二维码");
  });
});
