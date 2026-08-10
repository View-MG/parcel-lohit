import { Router } from "express";
import {
  getBorrowRecords,
  postBorrowRequest,
  putApproveBorrow,
  putRejectBorrow,
  putReturnBorrow
} from "../controllers/borrow.controller";

export const borrowRouter = Router();

borrowRouter.get("/", getBorrowRecords);
borrowRouter.post("/", postBorrowRequest);
borrowRouter.put("/:id/approve", putApproveBorrow);
borrowRouter.put("/:id/reject", putRejectBorrow);
borrowRouter.put("/:id/return", putReturnBorrow);
