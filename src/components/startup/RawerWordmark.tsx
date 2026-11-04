import { useId } from "react";

export function RawerWordmark() {
  const gradient = useId();
  return (
    <svg
      viewBox="55 30 555 220"
      fill="none"
      aria-hidden="true"
      className="startup-wordmark h-auto w-[min(440px,65vw)] overflow-visible"
    >
      <defs>
        <linearGradient
          id={gradient}
          gradientUnits="userSpaceOnUse"
          x1="92"
          y1="160"
          x2="568"
          y2="130"
        >
          <stop offset="0" stopColor="#f59468" />
          <stop offset=".22" stopColor="#ee6f9c" />
          <stop offset=".43" stopColor="#b478d6" />
          <stop offset=".65" stopColor="#7793e9" />
          <stop offset=".83" stopColor="#62b8d7" />
          <stop offset="1" stopColor="#63bda7" />
        </linearGradient>
      </defs>
      <path
        stroke={`url(#${gradient})`}
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength="1"
        d="M 92 205
          C 94 167 100 109 106 76
          C 108 64 114 63 126 62
          C 154 59 183 63 194 83
          C 217 116 170 143 99 139
          C 127 149 151 179 174 197
          C 194 218 215 198 232 176
          C 244 160 250 148 268 147
          C 288 145 298 156 293 174
          C 287 196 269 207 253 198
          C 235 188 244 161 265 151
          C 276 145 293 147 302 150
          C 297 167 292 192 300 199
          C 310 208 322 182 329 159
          C 332 149 335 149 337 161
          C 339 177 340 191 346 197
          C 354 206 365 177 372 157
          C 376 146 380 148 382 160
          C 384 177 386 191 392 197
          C 400 206 415 175 422 151
          C 421 164 427 175 441 173
          C 459 171 478 163 478 152
          C 478 138 456 138 446 151
          C 433 167 436 190 452 198
          C 469 207 491 195 506 174
          C 515 161 520 150 523 145
          C 520 164 516 184 513 200
          C 517 173 534 147 549 147
          C 558 147 564 150 568 155"
      />
    </svg>
  );
}
