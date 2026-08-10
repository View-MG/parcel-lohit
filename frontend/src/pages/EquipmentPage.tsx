import {
  Clock3,
  ImageOff,
  PackagePlus,
  RefreshCw,
  Search,
  UserRound
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadInventory, peekInventory } from "../api/cache";
import type { InventoryItem } from "../api/types";
import { FilterChip } from "../components/FilterChip";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate } from "../utils/format";
import { getDisplayImageUrl } from "../utils/image";
import {
  borrowStatusFilters,
  displayBorrowStatus,
  type BorrowStatusDisplay
} from "../utils/inventory";

interface EquipmentPageProps {
  onBorrow: (item: InventoryItem) => void;
}

type ImageFilter = "ทั้งหมด" | "มีรูป" | "ไม่มีรูป";

export const EquipmentPage = ({ onBorrow }: EquipmentPageProps) => {
  const [items, setItems] = useState<InventoryItem[]>(() => peekInventory() ?? []);
  const [loading, setLoading] = useState(() => peekInventory() === null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<BorrowStatusDisplay | "ทั้งหมด">("ทั้งหมด");
  const [imageFilter, setImageFilter] = useState<ImageFilter>("ทั้งหมด");

  const loadItems = useCallback(async (force = false) => {
    const cached = peekInventory();
    if (cached) setItems(cached);
    // มีข้อมูลเก่าอยู่แล้วให้แสดงต่อไประหว่างโหลด ไม่ต้องขึ้น spinner เต็มหน้า
    setLoading(!cached);
    setRefreshing(Boolean(cached) && force);
    setError("");
    try {
      setItems(await loadInventory(force));
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items
      .filter((item) => {
        const hasImage = Boolean(item.imageUrl.trim());
        return (
          (!keyword ||
            item.itemName.toLowerCase().includes(keyword) ||
            item.assetNumber.toLowerCase().includes(keyword) ||
            item.currentBorrower.toLowerCase().includes(keyword)) &&
          (status === "ทั้งหมด" || displayBorrowStatus(item) === status) &&
          (imageFilter === "ทั้งหมด" || (imageFilter === "มีรูป" ? hasImage : !hasImage))
        );
      })
      // ของที่เพิ่มล่าสุดมี sequence สูงสุด จึงเรียงมากไปน้อยเพื่อให้ของใหม่ขึ้นก่อน
      .sort((a, b) => b.sequence - a.sequence);
  }, [imageFilter, items, search, status]);

  const statusCounts = useMemo(() => {
    const counts: Record<BorrowStatusDisplay | "ทั้งหมด", number> = {
      ทั้งหมด: items.length,
      พร้อมใช้: 0,
      รออนุมัติ: 0,
      ถูกยืม: 0,
      ไม่พร้อมใช้งาน: 0
    };
    items.forEach((item) => {
      counts[displayBorrowStatus(item)] += 1;
    });
    return counts;
  }, [items]);

  return (
    <div className="grid gap-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-soft">
        <div className="mb-3">
          <h2 className="text-lg font-bold text-slate-950">เลือกครุภัณฑ์ที่ต้องการยืม</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            กด “เพิ่มไปยืม” ระบบจะเปิดแท็บยืม-คืนและกรอกชื่อรายการให้ทันที
          </p>
        </div>

        <p className="mt-3 text-xs font-medium text-slate-500">
          ระบบจำข้อมูลไว้เพื่อให้เปิดเร็วขึ้น หาของไม่เจอ? กด Reload
        </p>

        <div className="mt-1 grid gap-2 sm:grid-cols-[1fr_190px_48px]">
          <div className="relative min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              size={18}
              aria-hidden="true"
            />
            <input
              className="field-input pl-10"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ค้นหาชื่อหรือหมายเลขพัสดุ"
              aria-label="ค้นหาครุภัณฑ์"
            />
          </div>
          <select
            className="field-input"
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as BorrowStatusDisplay | "ทั้งหมด")
            }
            aria-label="กรองสถานะ"
          >
            <option value="ทั้งหมด">ทุกสถานะ</option>
            {borrowStatusFilters.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadItems(true)}
            disabled={refreshing}
            className="icon-button h-12 w-full disabled:opacity-60 sm:w-12"
            aria-label="โหลดข้อมูลใหม่"
            title="โหลดข้อมูลใหม่"
          >
            <RefreshCw
              size={18}
              className={refreshing ? "animate-spin" : undefined}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <FilterChip
            active={status === "ทั้งหมด" && imageFilter === "ทั้งหมด"}
            count={statusCounts["ทั้งหมด"]}
            onClick={() => {
              setStatus("ทั้งหมด");
              setImageFilter("ทั้งหมด");
            }}
          >
            ทั้งหมด
          </FilterChip>
          {borrowStatusFilters.map((value) => (
            <FilterChip
              key={value}
              active={status === value}
              count={statusCounts[value]}
              onClick={() => setStatus((current) => (current === value ? "ทั้งหมด" : value))}
            >
              {value}
            </FilterChip>
          ))}
          <FilterChip
            active={imageFilter === "มีรูป"}
            onClick={() =>
              setImageFilter((current) => (current === "มีรูป" ? "ทั้งหมด" : "มีรูป"))
            }
          >
            มีรูป
          </FilterChip>
          <FilterChip
            active={imageFilter === "ไม่มีรูป"}
            onClick={() =>
              setImageFilter((current) => (current === "ไม่มีรูป" ? "ทั้งหมด" : "ไม่มีรูป"))
            }
          >
            ไม่มีรูป
          </FilterChip>
        </div>
      </section>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadItems} />
      ) : filteredItems.length === 0 ? (
        <EmptyState label="ไม่พบครุภัณฑ์ตามเงื่อนไข" />
      ) : (
        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const available = item.borrowStatus === "พร้อมใช้" && item.condition === "ปกติ";
            return (
              <article
                key={item.id}
                className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-soft"
              >
                <div className="flex min-w-0 gap-3">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                    {item.imageUrl ? (
                      <img
                        src={getDisplayImageUrl(item.imageUrl)}
                        alt={item.itemName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-slate-400">
                        <ImageOff size={24} aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="break-all text-xs font-semibold text-slate-500">
                      {item.assetNumber}
                    </p>
                    <h3 className="mt-1 break-words text-base font-bold text-slate-950">
                      {item.itemName}
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <StatusBadge type="inventoryBorrow" value={displayBorrowStatus(item)} />
                      <StatusBadge type="condition" value={item.condition} />
                    </div>
                  </div>
                </div>

                {item.currentBorrower ? (
                  <div className="mt-3 grid grid-cols-[20px_1fr] gap-x-2 gap-y-1 border-t border-slate-100 pt-3 text-sm">
                    <UserRound size={17} className="mt-0.5 text-slate-400" aria-hidden="true" />
                    <p className="break-words font-semibold text-slate-800">{item.currentBorrower}</p>
                    <Clock3 size={17} className="mt-0.5 text-slate-400" aria-hidden="true" />
                    <p className="text-slate-600">
                      กำหนดคืน {item.dueDate ? formatDate(item.dueDate) : "ไม่ได้ระบุ"}
                    </p>
                  </div>
                ) : null}

                <div className="mt-auto pt-3">
                  <button
                    type="button"
                    onClick={() => onBorrow(item)}
                    disabled={!available}
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <PackagePlus size={18} aria-hidden="true" />
                    {available ? "เพิ่มไปยืม" : "ยังไม่พร้อมให้ยืม"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
};
