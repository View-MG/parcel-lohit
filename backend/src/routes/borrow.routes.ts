import { Router } from "express";
import {
  getBorrowRecords,
  postBorrowBatch,
  postBorrowRequest,
  putApproveBorrowGroup,
  putApproveBorrow,
  putRejectBorrow,
  putRejectBorrowGroup,
  putReturnBorrowGroup,
  putReturnBorrow
} from "../controllers/borrow.controller";

export const borrowRouter = Router();

borrowRouter.get("/", getBorrowRecords);
borrowRouter.post("/", postBorrowRequest);
borrowRouter.post("/batch", postBorrowBatch);
borrowRouter.put("/groups/:groupId/approve", putApproveBorrowGroup);
borrowRouter.put("/groups/:groupId/reject", putRejectBorrowGroup);
borrowRouter.put("/groups/:groupId/return", putReturnBorrowGroup);
borrowRouter.put("/:id/approve", putApproveBorrow);
borrowRouter.put("/:id/reject", putRejectBorrow);
borrowRouter.put("/:id/return", putReturnBorrow);
