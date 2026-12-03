import type { Metadata } from "next";

/**
 * JB347: the old driver app's addresses (/driver, /driver/jobs, …) each say
 * 「司机不用登录，请用办公室发给你的任务链接打开。」 - no shell, no sign-in
 * check, no driver manifest. Drivers work from /driver-task/<token>.
 */
export const metadata: Metadata = {
  title: "MSE Trace",
};

export default function DriverLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
