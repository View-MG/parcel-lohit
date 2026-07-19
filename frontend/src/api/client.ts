import type {
  BorrowActionResult,
  BorrowBatchPayload,
  BorrowBatchResult,
  BorrowFilters,
  BorrowPayload,
  BorrowRecord,
  FieldErrors,
  InventoryItem,
  InventoryPayload
} from "./types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000/api";

export class ApiError extends Error {
  errors?: FieldErrors;

  constructor(message: string, errors?: FieldErrors) {
    super(message);
    this.errors = errors;
  }
}

const parseResponse = async <T>(response: Response): Promise<T> => {
  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(payload.message ?? "เกิดข้อผิดพลาด", payload.errors);
  }

  return (payload.data ?? payload) as T;
};

const request = async <T>(path: string, options?: RequestInit) => {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers
    }
  });

  return parseResponse<T>(response);
};

const borrowQuery = (filters?: BorrowFilters) => {
  const params = new URLSearchParams();
  if (filters?.inventoryId) params.set("inventoryId", filters.inventoryId);
  if (filters?.borrower) params.set("borrower", filters.borrower);
  if (filters?.status) params.set("status", filters.status);
  if (filters?.search) params.set("search", filters.search);
  const query = params.toString();
  return query ? `/borrow?${query}` : "/borrow";
};

export const api = {
  listInventory: () => request<InventoryItem[]>("/inventory"),
  createInventory: (payload: InventoryPayload) =>
    request<InventoryItem>("/inventory", { method: "POST", body: JSON.stringify(payload) }),
  updateInventory: (id: string, payload: Partial<InventoryPayload>) =>
    request<InventoryItem>(`/inventory/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteInventory: (id: string, actionCode: string) =>
    request<void>(`/inventory/${encodeURIComponent(id)}`, {
      method: "DELETE",
      body: JSON.stringify({ actionCode })
    }),

  listBorrow: (filters?: BorrowFilters) => request<BorrowRecord[]>(borrowQuery(filters)),
  createBorrow: (payload: BorrowPayload) =>
    request<BorrowActionResult>("/borrow", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  createBorrowBatch: (payload: BorrowBatchPayload) =>
    request<BorrowBatchResult>("/borrow/batch", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  approveBorrow: (id: string, actionCode: string) =>
    request<BorrowActionResult>(`/borrow/${encodeURIComponent(id)}/approve`, {
      method: "PUT",
      body: JSON.stringify({ actionCode })
    }),
  rejectBorrow: (id: string, actionCode: string) =>
    request<BorrowActionResult>(`/borrow/${encodeURIComponent(id)}/reject`, {
      method: "PUT",
      body: JSON.stringify({ actionCode })
    }),
  returnBorrow: (id: string, actionCode: string) =>
    request<BorrowActionResult>(`/borrow/${encodeURIComponent(id)}/return`, {
      method: "PUT",
      body: JSON.stringify({ actionCode })
    }),
  approveBorrowGroup: (groupId: string, actionCode: string) =>
    request<BorrowBatchResult>(`/borrow/groups/${encodeURIComponent(groupId)}/approve`, {
      method: "PUT",
      body: JSON.stringify({ actionCode })
    }),
  rejectBorrowGroup: (groupId: string, actionCode: string) =>
    request<BorrowBatchResult>(`/borrow/groups/${encodeURIComponent(groupId)}/reject`, {
      method: "PUT",
      body: JSON.stringify({ actionCode })
    }),
  returnBorrowGroup: (groupId: string, actionCode: string) =>
    request<BorrowBatchResult>(`/borrow/groups/${encodeURIComponent(groupId)}/return`, {
      method: "PUT",
      body: JSON.stringify({ actionCode })
    }),

  uploadImage: async (file: File) => {
    const formData = new FormData();
    formData.append("image", file);
    const response = await fetch(`${API_BASE_URL}/upload`, {
      method: "POST",
      body: formData
    });
    return parseResponse<{ url: string }>(response);
  }
};
