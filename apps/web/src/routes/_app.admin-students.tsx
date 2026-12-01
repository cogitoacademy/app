import { createFileRoute, redirect } from "@tanstack/react-router";
import type { CogitoUser } from "@cogito-app/auth";

import { AdminStudentsPage } from "@/components/admin/admin-students-page";

export const Route = createFileRoute("/_app/admin-students")({
  head: () => ({
    meta: [
      {
        title: "Students · Cogito Academy",
      },
    ],
  }),
  component: AdminStudentsPage,
  beforeLoad: async ({ context }) => {
    const user = context.session?.data?.user as CogitoUser | undefined;
    if (user?.role !== "admin") {
      throw redirect({ to: "/dashboard" });
    }
  },
});
