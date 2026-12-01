import SourceMcpCheck from "@/components/SourceMcpCheck";
import AccountFrame from "@/components/account/AccountFrame";

export const metadata = { title: "Демонстрация MCP — ВузМост" };

export default function McpDemoPage() {
  return <AccountFrame>
    <h1>Демонстрация стороннего MCP</h1>
    <SourceMcpCheck />
  </AccountFrame>;
}
