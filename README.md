# Claude Gateway

Gateway cục bộ giúp sử dụng Claude Code với các model ChatGPT/Codex thông qua tài khoản ChatGPT đủ điều kiện. Claude Code quản lý phiên, công cụ và quyền; model GPT xử lý yêu cầu và quyết định lời gọi công cụ.

> **Trạng thái:** dự án thử nghiệm, không phải sản phẩm chính thức của OpenAI hay Anthropic. Giao thức và dịch vụ có thể thay đổi; xem [giới hạn](#giới-hạn) trước khi sử dụng.

## Yêu cầu

- Windows, PowerShell 5.1 trở lên và kết nối Internet. Bộ cài và lưu phiên được kiểm thử trên Windows.
- [Node.js 20 trở lên](https://nodejs.org/) và [Claude Code bản cài đặt native trên Windows](https://code.claude.com/docs/en/setup), với `node.exe` và `claude.exe` nằm trong PATH. Bộ khởi chạy hiện dùng `claude.exe`.
- Tài khoản ChatGPT đủ điều kiện và đồng ý cho ứng dụng sử dụng gói. OpenAI quyết định model, hạn mức và khả năng truy cập của từng tài khoản. Gateway không cần API key hay Codex CLI.
- Git nếu tải bằng `git clone`; có thể tải ZIP thay thế.

## Cài đặt

1. Trên GitHub, chọn **Code → Download ZIP**, giải nén vào thư mục muốn giữ lâu dài, rồi mở PowerShell trong thư mục đó. Hoặc clone repository:

   ```powershell
   git clone https://github.com/lttrung2001/claudegpt.git
   cd claudegpt
   ```

2. Chạy script cài đặt một lần:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
   ```

   Script kiểm tra Node.js và Claude Code, rồi thêm thư mục `gateway` của repository vào **PATH của tài khoản Windows hiện tại**. Không cài npm package hay thay đổi cấu hình Claude Code toàn cục. Giữ thư mục đã tải ở nguyên vị trí; nếu di chuyển, chạy lại script tại vị trí mới và xóa mục PATH cũ nếu muốn.

3. Mở **terminal mới** trong dự án cần làm việc và chạy:

   ```powershell
   claudegpt
   ```

   Lần đầu, mở liên kết được in ra nếu trình duyệt chưa tự mở, đăng nhập ChatGPT và cho phép dùng gói. Claude Code sẽ tự mở tại thư mục hiện hành. Các lần sau gateway sử dụng phiên đã lưu khi còn hiệu lực.

Để chạy bằng chuột, kéo thư mục dự án thả lên `gateway/claudegpt.cmd`. Nếu nhấp đúp mà không kéo thư mục, thư mục làm việc phụ thuộc cách Windows mở file, không nhất thiết là cửa sổ Explorer dự án đang xem.

## Chọn model

Trong phiên `claudegpt`, nhập `/model`:

| Lựa chọn | Model OpenAI | Model ID |
| --- | --- | --- |
| Fable hoặc Fable - GPT Astra | GPT-6.2 Astra | `gpt-6.2-astra` |
| Opus | GPT-6.2 Sol | `gpt-6.2-sol` |
| Sonnet | GPT-6.1 Terra | `gpt-6.1-terra` |
| Haiku | GPT-6 Luna | `gpt-6-luna` |

Opus/Sol là mặc định; effort khởi đầu là `medium`. Gateway thêm **Fable - GPT Astra** làm lựa chọn model tùy chỉnh và cũng chuyển yêu cầu có model ID Fable sang Astra. Một số lời gọi phụ của Claude Code cũng dùng model được gán cho Haiku. Các lựa chọn này sử dụng GPT, không gọi model Claude tương ứng. Để quay lại Claude thông thường, thoát phiên gateway và chạy `claude` như bình thường.

### Cấu hình tùy chọn

Đặt biến môi trường **trước khi chạy** `claudegpt`. Model phải có sẵn cho tài khoản và được phép dùng qua ChatGPT plan.

| Biến | Mặc định | Mục đích |
| --- | --- | --- |
| `GPT_FABLE_MODEL` | `gpt-6.2-astra` | Fable |
| `GPT_MODEL` | `gpt-6.2-sol` | Opus và model khởi đầu |
| `GPT_SONNET_MODEL` | `gpt-6.1-terra` | Sonnet |
| `GPT_HAIKU_MODEL` | `gpt-6-luna` | Haiku và các tác vụ phụ |
| `GATEWAY_PORT` | Cổng trống tự chọn | Cố định cổng localhost nếu cần |

Ví dụ trong PowerShell:

```powershell
$env:GPT_MODEL = 'gpt-6.1-sol'
claudegpt
```

Biến chỉ tồn tại trong cửa sổ PowerShell hiện tại, trừ khi bạn tự lưu chúng. Gateway chuyển `output_config.effort` sang `reasoning.effort`; nếu Claude Code không gửi giá trị, gateway dùng `medium`.

## Đăng nhập, bảo mật và mức sử dụng

Gateway dùng [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source/sign-in), yêu cầu bạn cấp quyền sử dụng gói; phiên đăng nhập Codex có sẵn không tự cấp quyền cho gateway. Trên Windows, token được mã hóa bằng DPAPI cho người dùng Windows hiện tại và lưu tại `%LOCALAPPDATA%\ClaudeGptGateway\session.dpapi`. Gateway tự làm mới token và chỉ cho một tiến trình dùng phiên đã lưu tại một thời điểm.

Để xóa phiên trên máy, thoát gateway rồi chạy:

```powershell
claudegpt --logout
```

Lệnh chỉ xóa phiên cục bộ. Để thu hồi quyền trên OpenAI, vào ChatGPT **Settings → Security and login → Sign in with ChatGPT**. Nếu phiên hết hạn, bị thu hồi hoặc không thể giải mã, bạn có thể cần xóa phiên và đăng nhập lại.

Gateway nghe tại `127.0.0.1`, dùng mã xác thực cục bộ được tạo mỗi phiên và từ chối yêu cầu có `Origin`. Prompt, nội dung file và kết quả công cụ mà Claude Code gửi tới gateway sẽ được gửi tới OpenAI. Theo dõi hạn mức trong [ChatGPT Settings → Usage](https://chatgpt.com/#settings/Usage). Nếu bạn cho phép dùng credits sau hạn mức, chi phí phát sinh tùy theo cài đặt tài khoản; OpenAI API và ChatGPT có hệ thống tính phí riêng. Chi phí Claude Code hiển thị cho model tùy chỉnh là ước tính, không phải hóa đơn ChatGPT.

## Giới hạn

- Gateway chuyển Claude Messages sang OpenAI Responses; nó không hỗ trợ toàn bộ giao thức hay mọi tính năng của Claude Code. Text, ảnh base64 của người dùng và function tools thông thường được xử lý; nội dung hoặc công cụ chưa hỗ trợ có thể báo lỗi. MCP, subagents và ảnh chưa được kiểm thử toàn diện.
- Phản hồi được đệm tới khi OpenAI hoàn tất rồi mới phát cho Claude Code, nên chưa hiển thị token theo thời gian thực. Số token đầu vào do gateway đếm là ước lượng; reasoning ẩn không được giữ giữa các lượt.
- Chỉ chạy một gateway dùng phiên đã lưu tại một thời điểm. Quyền truy cập model và tính năng ChatGPT plan có thể thay đổi theo tài khoản và [giới hạn preview](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).
- Repository có plugin `/gpt-assistant:ask` cũ trong `.claude-plugin/` và `skills/`; đó là tích hợp riêng gọi Codex, không cần thiết để chạy gateway.

## Xử lý sự cố

| Hiện tượng | Cách xử lý |
| --- | --- |
| `claudegpt` không được nhận diện | Mở terminal mới sau khi cài. Chạy lại `install.ps1` từ thư mục repository và kiểm tra `gateway/claudegpt.cmd` vẫn tồn tại. |
| Không tìm thấy `node` hoặc `claude` | Cài các công cụ trong phần yêu cầu và mở terminal mới trước khi chạy lại script. |
| Gateway khác đang dùng phiên | Thoát phiên `claudegpt` đang mở rồi thử lại. |
| Không đăng nhập được hoặc token hết hạn | Đóng gateway, chạy `claudegpt --logout`, sau đó chạy `claudegpt` và cấp quyền lại. |
| Model không khả dụng hoặc hết hạn mức | Kiểm tra model và hạn mức trong ChatGPT; chọn model khác được tài khoản hỗ trợ bằng biến môi trường tương ứng. |
| Báo `unrecognized_model` hoặc chi phí hiển thị lạ | Claude Code có thể không nhận diện tên GPT; nếu yêu cầu vẫn hoàn tất, kiểm tra model và mức dùng thực tế trong ChatGPT. |

## Phát triển và kiểm thử

Không cần cài dependency npm để chạy các kiểm thử chuyển đổi:

```powershell
node gateway/test.mjs
```

Mã gateway nằm trong `gateway/`; `install.ps1` chỉ cấu hình PATH. Không commit thông tin đăng nhập, token hoặc log chứa dữ liệu nhạy cảm.

## Giấy phép

Phát hành theo [MIT License](LICENSE).
