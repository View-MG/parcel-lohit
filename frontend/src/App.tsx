import { Boxes, ClipboardPenLine, PackageCheck } from "lucide-react";
import { useCallback, useState } from "react";
import { ToastViewport, type ToastMessage } from "./components/Toast";
import { BorrowPage } from "./pages/BorrowPage";
import { EquipmentPage } from "./pages/EquipmentPage";
import { InventoryPage } from "./pages/InventoryPage";

type TabId = "equipment" | "borrow" | "inventory";
export type Notify = (message: string, type?: ToastMessage["type"]) => void;

const tabs = [
  { id: "equipment" as const, label: "ครุภัณฑ์", Icon: Boxes },
  { id: "borrow" as const, label: "ยืม-คืน", Icon: ClipboardPenLine },
  { id: "inventory" as const, label: "จัดการพัสดุ", Icon: PackageCheck }
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("equipment");
  const [initialBorrowInventoryId, setInitialBorrowInventoryId] = useState("");
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback<Notify>((message, type = "success") => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 4200);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-3 py-3 sm:px-5 lg:px-8">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-950 sm:text-xl">
              ระบบครุภัณฑ์และยืม-คืนพัสดุ
            </h1>
            <p className="text-sm text-slate-500">เลือกของ ทำรายการ และติดตามการคืนในที่เดียว</p>
          </div>

          <nav className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1" aria-label="โมดูล">
            {tabs.map(({ id, label, Icon }) => {
              const active = id === activeTab;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex h-12 items-center justify-center gap-2 rounded-md text-sm font-semibold transition ${
                    active
                      ? "bg-white text-slate-950 shadow-sm"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-950"
                  }`}
                >
                  <Icon size={18} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 py-4 sm:px-5 lg:px-8">
        {activeTab === "equipment" ? (
          <EquipmentPage
            onBorrow={(item) => {
              setInitialBorrowInventoryId(item.id);
              setActiveTab("borrow");
            }}
          />
        ) : activeTab === "borrow" ? (
          <BorrowPage
            notify={notify}
            initialInventoryId={initialBorrowInventoryId}
            onInitialSelectionHandled={() => setInitialBorrowInventoryId("")}
          />
        ) : (
          <InventoryPage notify={notify} />
        )}
      </main>

      <ToastViewport
        toasts={toasts}
        onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))}
      />
    </div>
  );
}
