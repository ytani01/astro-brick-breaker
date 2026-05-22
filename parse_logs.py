import json
import re

log_path = "/home/ytani/.gemini/antigravity-ide/brain/6de3b2fd-da69-4fef-8f6f-e66a7743067a/.system_generated/logs/transcript.jsonl"
out_path = "/home/ytani/work/astro-brick-breaker/chat_history.md"

def clean_content(text):
    if not text:
        return ""
    return text.strip()

with open(log_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

md_content = "# Neon Breaker - 開発チャット履歴ログ\n\nこのファイルは、Astroを使用したブロック崩しゲーム「Neon Breaker」の開発時における、ユーザーとAIアシスタント（Antigravity）のチャットやり取りをまとめた履歴です。\n\n---\n\n"

for line in lines:
    try:
        data = json.loads(line)
        source = data.get("source")
        msg_type = data.get("type")
        content = data.get("content", "")
        
        if source == "USER_EXPLICIT" and msg_type == "USER_INPUT":
            # XMLタグ <USER_REQUEST> の中身を抽出
            req_match = re.search(r"<USER_REQUEST>(.*?)</USER_REQUEST>", content, re.DOTALL)
            req_text = req_match.group(1).strip() if req_match else content.strip()
            if not req_text:
                # 空のリクエスト（承認等）の場合はスキップ、あるいは承認と明記
                if "approved" in content:
                    md_content += "## 👤 ユーザー\n\n*(実装計画を承認しました)*\n\n"
                continue
            md_content += f"## 👤 ユーザー\n\n{req_text}\n\n"
            
        elif source == "MODEL" and msg_type == "PLANNER_RESPONSE":
            if not content:
                continue
            md_content += f"## 🤖 アシスタント (Antigravity)\n\n{content}\n\n---\n\n"
    except Exception as e:
        continue

with open(out_path, 'w', encoding='utf-8') as f:
    f.write(md_content)

print("Markdown chat history generated successfully!")
