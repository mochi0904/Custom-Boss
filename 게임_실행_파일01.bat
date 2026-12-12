@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo ASTRA 게임 서버를 시작합니다.
echo 브라우저에서 http://localhost:8000 을 엽니다.
start "" http://localhost:8000
py -m http.server 8000
pause
