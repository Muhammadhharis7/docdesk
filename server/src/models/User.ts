import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true },
);

export type UserFields = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<UserFields>;

export const User = model("User", userSchema);

export interface PublicUser {
  id: string;
  email: string;
}

export function toPublicUser(user: { _id: { toString(): string }; email: string }): PublicUser {
  return { id: user._id.toString(), email: user.email };
}
