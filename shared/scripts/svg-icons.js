/**
 * SVG icon factory and shared Desktop Mail / Desktop Calendar UI helpers.
 * Uses strict DOM methods (no innerHTML) to comply with Trusted Types CSP.
 */
(function(NS) {
  if (NS.__svgIconsLoaded) return;
  NS.__svgIconsLoaded = true;

  const svgNS = 'http://www.w3.org/2000/svg';
  const _curHost = (window.location.hostname || '').toLowerCase();
  const isCalendar = (typeof APP_KIND !== 'undefined')
    ? (APP_KIND === 'calendar')
    : (typeof window.__DESKTOP_APP_KIND__ !== 'undefined'
      ? window.__DESKTOP_APP_KIND__ === 'calendar'
      : (_curHost === 'calendar.google.com' || _curHost.endsWith('.calendar.google.com')));

  const KOFI_BADGE_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAkQAAACSCAMAAACTxiVzAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAGVUExURQAAAL+f/7+f/7+X/7+a/7+b/7+X/7+c/7+Z/8Gc/8Ka/7+a/8Kb/7+b/7+Z/8Gb/8Gc/8Ga/7+a/8Ka/8Ca/8Gb/7+b/8GZ/8Ka/8Ca/8Ga/7+a/8Kb/8Cb/8Ga/8Gb/8Cb/8Ca/8Gc/8Cc/8Ga/8Cb/8Gb//////v5//v4///18f/18Pfz//jy//fy//Hx8fPt//Ts//Ps///r4v/q4vDm/+/m///g1Ozg/+vg/+vf/+Pj4+ja/+fa/+jZ/+fZ///Wxf/WxP/VxOTU/+TT/+PT///Mt//MtuDN///Ltt/N/9XV1dzH/9zG///BqP/Bp9jB/9nA/9fB/9jA/9S7/9W6/9S6//+3mf+2mcfHx9G0/9C0//+si/+sis2u/8yu/8yt/8mo/8io/8mn/8in//+ifP+ie7m5ucWi/8Wh//+YbcGb//+Xbaurq/+NXv+DUJ2dnf95Qv95Qf9vM/9uM5CQkI+Pj/9kJf9kJP9aFoKCgoGBgXR0dHNzc2ZmZmVlZVhYWFdXV0pKSklJSTw8PC4uLiAgIBzWdrkAAAAndFJOUwAQICAwQEBQUF9gYHBwcI+QkJCfn6CgoK+vsLC/v8DPz9Df39/g79YnwYwAAA++SURBVHja7Nz9T9tGGAdwp6NsFVIqITSNrVWrlfEkE7hqUFzApHRqqLwksJVIboPVpuJl1PGssaFl89qMlDr+u0fOAZ9zfo2DYMnz+a3n1BwPX+7OdwlcNKnJ9PTs/QfzGhoL8w/uzk6nJ1PcsKSmZh5gWcfT/Zmpz4aQoPRdLOV4u5swR5OYIHRm9ovBB6FvsXzINjfFDSKNq2iULEaTOAqhZDG6MYslQ6yZGEvsWziToWSDUeo2Fgv5uZ2KNJXhaggFmIswpU3gVIYCzU2ELoewSCjMLS5QGiuEwqUxQyixNM5l6PJmtAmsDYpqAp/tUVLznk/6KcwQimEuxbFwnxrFcptjTGFVUDy3cEGEhr4s+hJrguL6CiczlNhNjoaTGRrAHA5EKLE0DkQoqfkUDkQoqTQORGhoq6LPsRYo6QPaN1gKNKg7HHEDK4EGl8JlNRrO0hr/8gdK4A7OZiix1ICz2W5drm5KUqFQWBF8rBQKRUmqysoulnm0TcU/v1dKKzzEkxWK8j4We1TNcBx3L06CilkYUG4TczSy+42pGBESIJF1BSs+ilLcpBaRugGJreBoNIJuRv7Q61sefIgs8FXCmo+cNDetRbINDvFQb7Za7VPT7FgBOuZpu91qHtXKQOFxMBo10xEPzkpwrtbqWHF12keik6I6ln20fB1tv1qGHt20BtTWoSeDKRot97jvtHB7WSDEtpWAqWOKRtIcN6+F44HQO1YyH0RcF42geS76gki3EjNFIASs/CjhIk9mNXccPp203jeb+pnDGkPvajbftz5+NC1apwxEBSs/XiF6Al2ieRGEll5+CNGV9ZOOkyIRujIqln6cQqTy0PXhPAVHcQLEPtWZ9n+XsPTjFKIqdImW7SR+hPpW5f/gUDR+IRLogegEBkPPhyKuii7Prlw9o3o0XWWIVDsBzlyUOEUfwh7QZKnPpow7S1GopSwQOx5NVxkihX681yGJskV07CSqmp81YPHruLcU/Yx8h2m62hBJ0PWv1WVCbCJ9/Nq0iCPoUvxDhG8AYEQ+VyB2mKarDdEydJlWVwtcnr5uNA62lqBn6VWj0Xj1GGhNeqMaHlrUbaS4IQIBF+NBeGASw8P1CJFA/fR1oLz827A1lkiEfjNsx1vgOLUnsBrYPlIDWiF2iGAdk+JPASYxClyTEC1Sq5kaEFRmiOMlgOckUrYDuGC6lkFwZBHkX7n4IQIZs+KrCLbM8traG4+mqwwRfeQhOhk6Ngw6Rc8NWoMOEfEnEIcWUYYzfFiI1nZ6KnkAPHMLIwCx8M6n6fqFqGG4/H5suBz0h8gEQqRHtLAQSU5LBXrwQ2y+BPZUMkc1XX2IDvtCtGWEeEyFiEgWIk0CWxXD4mcRiCrbtHM9Q/SHEeJgyCFSAfDI7f8cInY6WzLC/PX9MELE1kO69EMDWVF9Wli7SrWq1CPeOfJL1XqV+pqsOulSghCx/Qnvw/BDtGWEeuoOURuIcoIQUSUqCoSsOQoC0X0GkQWbotEUwXmFRzs5IeCBEKrn1wpZusVNFrLgXA2ibjovDfscsFLkwZZb3w+6FU8uU98E2HLCmVXPJvYm2XU5uA+l/UsL0Wsj1E/uEOlA1Oins1ghApsdASHwl07NeD3KLQOxoPV5AYSqydm+zzWpq+Buock8UPigGFWyQNtQNV97AtCYGFWz3pdfgBvv0eTTH74e3IcN9ZJC9KsR6rUrRKb73AO68nFCVHUiEBwiehWu0KUB288+IVK2AdyZ2eP7WxzqOhB0rUNywd6JtZ0FN17WKOoqczl+iNj+lJjIM91NvtnIhugXI9RLeov6VAQ6U6fQtRwjRG+zTgTCQ6R6bHA/caWQDZEEbjmSIRrvxETNASOn+r+lj72TpxKwtrXAr7odN0R7PDBKwX3I1C9lx/qVEepHIMqfOuaJDj01+m1plagh2lWKYFvRQkNE3wBU5mCp4BMiFlNsKtSr0c9knoAHQfNSAS8KvevDUmKFiGSaVaFHfBa/P5QQie4Q/WCEegweTunbvIl97JF/FzFECtgkpji7gSF6lM9nwGUxn1+Anoza/9POrFUqzy6uy0EHWovPKpLzUkVj7cG5zKP8I3bYKlHX6cuxQrRB92dt4b/2zve3beOM41QaY0O9GUuHbkU2pOhgm4yjSJtgEXYj2UCiYkJDYCrcGBC1KqVbIBIuafwiMAonbu3W9t9dW6b15fGLC0mdXb7w83lp0uTp7sPnnvshyo15nl7195rdoIuFAluJGlOJsAD7INOhN2QAVs6O0bEUkcgLlMojEU5AsyufAhFL1BnFCRWsnTjX8zDTGfcIKBCOo7k5nfe+xpwplQNFnOB1z8sRdREAdcea4fnhwEsejsIwjGvgSXjGUPtTEP8JF6mGKE/Skg2tKlRUhfT2q/guJJrwOkuil4Y9abhKu6BE7ecqn0QcilB5Q6NEODeAValw0tZO8KZRLfKMywtI53W7zTGrennZ3mWyhfZFMdHA3rjAPNEG7qHfZIBqwj2QhvkWEqFFL3bZ77l5+7NVl+ifaCO1YQGJMKLNlohDESqvqcwSITJ6bnrd0tdy05ouBh5o32RGg1TZMSZPeFY6SfPHVEw8KDklgiQ7VNcd3FEb8kTILm0k6vCmtOxQ9NLQlyEQNTO9ZWrPc0vU03ogbneWaJsaL6Bz1DlDHueNoWyKaMIIZxpDokcd3bh1wSD5So2Q4rGfUyJcpMma15C64Hytqq0kChLbY392EYqKBaL+L6cx+2jPnFtBngVrGGzmkght0qBZJkCCxGyjoel5RG/mDxJ4pIYJj9sJavKBtNlVLrmXUyJc5IsB2J5+NDwLgwSfI1IVlYiKeoCeKMdU0f+1t6j1X+2f4OvXdQ5E2fNEUQO5a7ZENOHYgLgmiRqcnXBqs4OWKLBnbrzdWa9dYnJlkNFvrKGnSau9k1si3zWygzIA0LaTaEhbEic8wEI+8QNufkJvdECZC63iV/G3bIlSax9DVJRRoiY1jmeQqOUa2TJ/jQewRBxWGB8RgbrG3BI1ZpZo7Sq+d/aC9seuvjEO71dczC4CTF3DjyyJOEXNlohD0QaepgIS1a5CIqzI5ZOoZpTIvJ4Y5pbo4XskQhkAaM4uEe5cn+5yhUU/GhxaTWXTYL+OIhWUaIwPmyERhSKMSa5bom12yAVXH4muXyL7SMTfGTp0AcUicmiSj4OjPqZCikjEjx0k4sM0yPp+C/VwhRJ1I2akgL5S5bW6EzZMEiHBNdQJR9PBrDnRVsQko33EjCwlCpBZIykyWvR6xU1ACsGhGSXa1h5LHtxw3tmp0SEriQI0ZyZbmAHW/sCFibRgxnQ5UgWFR2ctw6QoJYOMhUT0PepdN8mDl7wtdgr+6eTXg13YB4cK5kSokBZN7tETDtVols5SogEmhTLx0/deM0mkeBPUd9hch88/oDXlZn6JAtwD8PkDa4kYD0kR+jN8gzHBj49djaPpDhKwPlLFJYIlQ62nom8QhynvQO+qJFIeFW/dnxCYWqVNi6wsUYf2fmxod6UFugAfLK9EYzLxu/WEqKpDkgX+hE1rifykEH1XZ/V1Ymi/4mo8gni0ilpIIvwkRFWbIPS11IMaxzcEIkuJuukFii9xOCO8+GaJBphQ1SVp6KPNzbGeRHk7eSXC/bG343PUDsqADUbfYvLeUqIgOVp/56b535s4o/6vm+Id1jmwLJ5fos1BzBZ+26itPVHu5Akab9Vo1EOhqH11Eo29y7r+PhbceIuH8A07E1kiXbDN87MHGwih+l1rW+Pk4a4qINFgeo24w0xdxNeXKYP7yEBsJELxT9A36ay+PO/JvllxU7zAHDU2MeSXiMGnQYy5X6uZh84NfQhrL1F6nd9vt30XIcH8STa38CgYJIq8xIfCqQ08yzieqJFREYkw3X7/rOgNhGkqQ2O9vT69TWCZEyEb3EPnRBo9frziEsdaIGoGI6VsJepxjIlZQ32BHgUiW4ngMPG1YricVSonl5YfG94kCXMLSTSuGi4CU5mObWKNqqifICvKwx4CEYaudhIFqScKdL9CfYFxy6fFVDuJzLudu4ph3ZooJ9PN2N+8YTicLRGIqoaLmMvQVNYSoSp2sfyVgxfazo+qspeoGqZ6KrChhlRfxo1E9hKpcVpir6cAtxniSoRyMttVjkNsGag+L/7lxcjniyQJPEMcspVooG2R/qXuZvP0JD4Z/ZCdRM1AaXT0IR81juGLQtYSxfS09jYPGKJWanrDo3Ly2dgoS5bR4WIScdE7IyoDPbk2EgEfA7R8Fj091t59XlVF6LVSdINnI67weJ/5w4u6bE0YUiDKuv0gvgVtBuso0LpgrBKErf/E2/u7oQJEeFnOJ5PTulo5iShoeheKaEkk3ZUPd7CFTf8T3+xZqxrLDw/1MsSatkLbyUYORXtYjGd4KyxmuIfqWhgNQ1rVKRCI7IlCKoChnMOowFWHYRRlXc2SUfT+i0SoWkuJwDqmoPGrUybq+6ltjG1VAlip8uStRrbYS4QJhPoxfnXKHIamJ/2M9LAE8I1FaeYyJQI9vNA85l3fdZn67mF8HLlTWFYgkterlSoR0yGLTo/fvXqqp9O7P52cwrI6ZlDKDERr0srlS6RPsD06OtU4Pjw8OOenQ+il7YLslP1O3lBauWyJeN5s7zQbvLr636oc8EYiaeTSJWKL0KWZ2a9fOjRS5YDxvTRy6RKxRdm/bH7UT8zRlsWGBKISJTITNbDz9cjYkb3t07pLiYHoC2nja8dZVrngFatH+GlXcPy2X6dtjKXwpYzvfy+WnSWVG169e/pi9+3B0YSDg71XEAirkmUxii6QNr52Fp1PVTa8yJuNJ7/PeVO45/xDFSVq5lCoO5LKvSncdT5SxYlaopAw5SNnQc1C1GsaDWrJFPHNYsGZUzMyCp80PVfnYSsQg24cc07FdlvYs69iQhkJ3UwqjrMktSDY8KnjOH+TahBs+KvjOPNSDYIN847jVKQaBBs+cM74p9SDYDNffc6CVIRg1ZtJfyZY92bSnwmWC2cXzElVCLPyRyfmX1IXwmwsOmdIai1YptUxlWWpDWG2QAT+LNUhzByIJCsS7AORDNAEy0AEPpEaEYqv3+vcktxaKMjiB04S2REiWHRm4C9SK0IR7jhMRUZoQgEWK845khYJlgkRc1uqRsjLbSdGkmthRj50dGT5QyjKnxxHLBKuwiHp0QTbvszMbRnpC+9lmXJq5pZYJBQc2zMVmbsWjNypOPmYl2AkgATLHzq5ufWx1JfAfBJ3ZRKMhBlZnHPOEI2EmVmeTA6JRsLMLC5UnBn5w12pPkGpe3OODbfm70kd3nCDEIRsPPr4M6nKm8nS3+dhkC2VuYU7d+8tyba1G8Ly0md37yzM5RToNzBuy44+4tUTAAAAAElFTkSuQmCC';

  function createSvgIcon(type) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('shape-rendering', 'geometricPrecision');
    svg.style.pointerEvents = 'none';

    if (type === 'menu') {
      // 3 clean horizontal lines matching Gemini Desktop app
      [3.5, 8, 12.5].forEach((y) => {
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', '2');
        line.setAttribute('y1', y.toString());
        line.setAttribute('x2', '14');
        line.setAttribute('y2', y.toString());
        line.setAttribute('stroke', 'currentColor');
        line.setAttribute('stroke-width', '1.5');
        line.setAttribute('stroke-linecap', 'round');
        svg.appendChild(line);
      });
    } else if (type === 'min') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 2,8 L 14,8');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.4');
      svg.appendChild(path);
    } else if (type === 'max') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '2.5');
      rect.setAttribute('y', '2.5');
      rect.setAttribute('width', '11');
      rect.setAttribute('height', '11');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.4');
      svg.appendChild(rect);
    } else if (type === 'close') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 3,3 L 13,13 M 13,3 L 3,13');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.4');
      svg.appendChild(path);
    } else if (type === 'back') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 12.5,8 L 3.5,8 M 7.5,4 L 3.5,8 L 7.5,12');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    } else if (type === 'badge') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '2');
      rect.setAttribute('y', '3.5');
      rect.setAttribute('width', '12');
      rect.setAttribute('height', '9');
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.4');
      svg.appendChild(rect);
      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '13');
      circle.setAttribute('cy', '3.5');
      circle.setAttribute('r', '2.5');
      circle.setAttribute('fill', '#eb4034');
      svg.appendChild(circle);
    } else if (type === 'gear') {
      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '8');
      circle.setAttribute('cy', '8');
      circle.setAttribute('r', '3');
      circle.setAttribute('fill', 'none');
      circle.setAttribute('stroke', 'currentColor');
      circle.setAttribute('stroke-width', '1.4');

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M8,1 L8,3 M8,13 L8,15 M1,8 L3,8 M13,8 L15,8 M3,3 L4.5,4.5 M11.5,11.5 L13,13 M3,13 L4.5,11.5 M11.5,4.5 L13,3');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.4');
      svg.appendChild(circle);
      svg.appendChild(path);
    } else if (type === 'shield') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,1.5 L 14,4 C 14,10 8,14.5 8,14.5 C 8,14.5 2,10 2,4 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.4');
      svg.appendChild(path);
    } else if (type === 'info') {
      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '8');
      circle.setAttribute('cy', '8');
      circle.setAttribute('r', '6.5');
      circle.setAttribute('fill', 'none');
      circle.setAttribute('stroke', 'currentColor');
      circle.setAttribute('stroke-width', '1.4');

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,7 L 8,11.5 M 8,4.5 L 8.01,4.5');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(circle);
      svg.appendChild(path);
    } else if (type === 'plus') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,2.5 L 8,13.5 M 2.5,8 L 13.5,8');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    } else if (type === 'users') {
      const head = document.createElementNS(svgNS, 'circle');
      head.setAttribute('cx', '6.5');
      head.setAttribute('cy', '5.5');
      head.setAttribute('r', '2.5');
      head.setAttribute('fill', 'none');
      head.setAttribute('stroke', 'currentColor');
      head.setAttribute('stroke-width', '1.4');
      const body = document.createElementNS(svgNS, 'path');
      body.setAttribute('d', 'M 2,13.5 C 2,10.8 4,9.5 6.5,9.5 C 9,9.5 11,10.8 11,13.5');
      body.setAttribute('fill', 'none');
      body.setAttribute('stroke', 'currentColor');
      body.setAttribute('stroke-width', '1.4');
      body.setAttribute('stroke-linecap', 'round');
      const head2 = document.createElementNS(svgNS, 'circle');
      head2.setAttribute('cx', '11.5');
      head2.setAttribute('cy', '6');
      head2.setAttribute('r', '1.8');
      head2.setAttribute('fill', 'none');
      head2.setAttribute('stroke', 'currentColor');
      head2.setAttribute('stroke-width', '1.3');
      const body2 = document.createElementNS(svgNS, 'path');
      body2.setAttribute('d', 'M 11.5,9.8 C 13.2,9.8 14.5,10.9 14.5,13');
      body2.setAttribute('fill', 'none');
      body2.setAttribute('stroke', 'currentColor');
      body2.setAttribute('stroke-width', '1.3');
      body2.setAttribute('stroke-linecap', 'round');
      svg.appendChild(head);
      svg.appendChild(body);
      svg.appendChild(head2);
      svg.appendChild(body2);
    } else if (type === 'user') {
      const head = document.createElementNS(svgNS, 'circle');
      head.setAttribute('cx', '8');
      head.setAttribute('cy', '5.5');
      head.setAttribute('r', '2.5');
      head.setAttribute('fill', 'none');
      head.setAttribute('stroke', 'currentColor');
      head.setAttribute('stroke-width', '1.4');
      const body = document.createElementNS(svgNS, 'path');
      body.setAttribute('d', 'M 3.2,13.5 C 3.2,10.8 5.2,9.5 8,9.5 C 10.8,9.5 12.8,10.8 12.8,13.5');
      body.setAttribute('fill', 'none');
      body.setAttribute('stroke', 'currentColor');
      body.setAttribute('stroke-width', '1.4');
      body.setAttribute('stroke-linecap', 'round');
      svg.appendChild(head);
      svg.appendChild(body);
    } else if (type === 'bell') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,2 C 5.5,2 4.5,4 4.5,7 C 4.5,9.5 3,11 3,11 L 13,11 C 13,11 11.5,9.5 11.5,7 C 11.5,4 10.5,2 8,2 Z M 6.5,12 C 6.5,12.8 7.2,13.5 8,13.5 C 8.8,13.5 9.5,12.8 9.5,12');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      svg.appendChild(path);
    } else if (type === 'palette') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,1.5 C 4.4,1.5 1.5,4.4 1.5,8 C 1.5,11.6 4.4,14.5 8,14.5 C 8.8,14.5 9.5,13.8 9.5,13 C 9.5,12.6 9.3,12.3 9.1,12 C 8.9,11.7 8.8,11.4 8.8,11 C 8.8,10.2 9.4,9.5 10.2,9.5 L 11.5,9.5 C 13.2,9.5 14.5,8.2 14.5,6.5 C 14.5,3.7 11.6,1.5 8,1.5 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      svg.appendChild(path);
      [[4.5, 6], [7, 4.5], [10, 5], [5.5, 9.5]].forEach(([cx, cy]) => {
        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', cx.toString());
        dot.setAttribute('cy', cy.toString());
        dot.setAttribute('r', '0.9');
        dot.setAttribute('fill', 'currentColor');
        svg.appendChild(dot);
      });
    } else if (type === 'login') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 6,3 L 3,3 C 2.4,3 2,3.4 2,4 L 2,12 C 2,12.6 2.4,13 3,13 L 6,13 M 9,11 L 12,8 L 9,5 M 5,8 L 12,8');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    } else if (type === 'link') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 6.5,9.5 C 5,11 3.5,11 2.5,10 C 1.5,9 1.5,7.5 3,6 L 5.5,3.5 C 7,2 8.5,2 9.5,3 M 9.5,6.5 C 11,5 12.5,5 13.5,6 C 14.5,7 14.5,8.5 13,10 L 10.5,12.5 C 9,14 7.5,14 6.5,13 M 5.5,10.5 L 10.5,5.5');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    } else if (type === 'mic') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '5.5');
      rect.setAttribute('y', '2');
      rect.setAttribute('width', '5');
      rect.setAttribute('height', '8');
      rect.setAttribute('rx', '2.5');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.3');

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 3,7 C 3,9.8 5.2,12 8,12 C 10.8,12 13,9.8 13,7 M 8,12 L 8,14.5 M 5.5,14.5 L 10.5,14.5');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(rect);
      svg.appendChild(path);
    } else if (type === 'camera') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '2');
      rect.setAttribute('y', '4');
      rect.setAttribute('width', '8.5');
      rect.setAttribute('height', '8');
      rect.setAttribute('rx', '1.5');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.3');

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 10.5,6.5 L 14,4.5 L 14,11.5 L 10.5,9.5 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      svg.appendChild(rect);
      svg.appendChild(path);
    } else if (type === 'location') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,1.5 C 5.5,1.5 3.5,3.5 3.5,6 C 3.5,9.5 8,14.5 8,14.5 C 8,14.5 12.5,9.5 12.5,6 C 12.5,3.5 10.5,1.5 8,1.5 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');

      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '8');
      circle.setAttribute('cy', '6');
      circle.setAttribute('r', '2');
      circle.setAttribute('fill', 'currentColor');
      svg.appendChild(path);
      svg.appendChild(circle);
    } else if (type === 'keyboard') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '1.5');
      rect.setAttribute('y', '3.5');
      rect.setAttribute('width', '13');
      rect.setAttribute('height', '9');
      rect.setAttribute('rx', '1.5');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.3');

      const keysPath = document.createElementNS(svgNS, 'path');
      keysPath.setAttribute('d', 'M 4,6.5 L 5,6.5 M 7,6.5 L 9,6.5 M 11,6.5 L 12,6.5 M 4,9.5 L 12,9.5');
      keysPath.setAttribute('stroke', 'currentColor');
      keysPath.setAttribute('stroke-width', '1.4');
      keysPath.setAttribute('stroke-linecap', 'round');

      svg.appendChild(rect);
      svg.appendChild(keysPath);
    } else if (type === 'bug') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 5,6 L 3,4 M 11,6 L 13,4 M 5,10 L 3,12 M 11,10 L 13,12 M 2,8 L 4,8 M 12,8 L 14,8 M 8,4 C 6.3,4 5,5.3 5,7 L 5,10 C 5,11.7 6.3,13 8,13 C 9.7,13 11,11.7 11,10 L 11,7 C 11,5.3 9.7,4 8,4 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.2');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    } else if (type === 'mail-logo') {
      svg.setAttribute('viewBox', '0 0 512 512');
      const defs = document.createElementNS(svgNS, 'defs');

      const gBack = document.createElementNS(svgNS, 'linearGradient');
      gBack.setAttribute('id', 'dtMailBack');
      gBack.setAttribute('x1', '0%');
      gBack.setAttribute('y1', '0%');
      gBack.setAttribute('x2', '0%');
      gBack.setAttribute('y2', '100%');
      [['0%', '#ea580c'], ['60%', '#c2410c'], ['100%', '#9a3412']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gBack.appendChild(s);
      });

      const gFront = document.createElementNS(svgNS, 'linearGradient');
      gFront.setAttribute('id', 'dtMailFront');
      gFront.setAttribute('x1', '0%');
      gFront.setAttribute('y1', '0%');
      gFront.setAttribute('x2', '0%');
      gFront.setAttribute('y2', '100%');
      [['0%', '#fb923c'], ['20%', '#f97316'], ['85%', '#ea580c'], ['100%', '#c2410c']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gFront.appendChild(s);
      });

      const clip = document.createElementNS(svgNS, 'clipPath');
      clip.setAttribute('id', 'dtMailClip');
      const clipRect = document.createElementNS(svgNS, 'rect');
      clipRect.setAttribute('x', '56');
      clipRect.setAttribute('y', '80');
      clipRect.setAttribute('width', '400');
      clipRect.setAttribute('height', '370');
      clipRect.setAttribute('rx', '68');
      clip.appendChild(clipRect);

      defs.appendChild(gBack);
      defs.appendChild(gFront);
      defs.appendChild(clip);
      svg.appendChild(defs);

      const back = document.createElementNS(svgNS, 'rect');
      back.setAttribute('x', '56');
      back.setAttribute('y', '80');
      back.setAttribute('width', '400');
      back.setAttribute('height', '370');
      back.setAttribute('rx', '68');
      back.setAttribute('fill', 'url(#dtMailBack)');
      back.setAttribute('stroke', '#9a3412');
      back.setAttribute('stroke-width', '2');
      svg.appendChild(back);

      const sheet = document.createElementNS(svgNS, 'rect');
      sheet.setAttribute('x', '84');
      sheet.setAttribute('y', '92');
      sheet.setAttribute('width', '344');
      sheet.setAttribute('height', '320');
      sheet.setAttribute('rx', '36');
      sheet.setAttribute('fill', '#ffffff');
      sheet.setAttribute('stroke', '#e2e8f0');
      sheet.setAttribute('stroke-width', '1.5');
      svg.appendChild(sheet);

      [[132, 136, 144, 18, 9, '#94a3b8', '0.85'],
       [132, 172, 248, 18, 9, '#cbd5e1', '0.9'],
       [132, 208, 192, 18, 9, '#e2e8f0', '0.85']].forEach(([x, y, w, h, rx, col, op]) => {
        const line = document.createElementNS(svgNS, 'rect');
        line.setAttribute('x', String(x));
        line.setAttribute('y', String(y));
        line.setAttribute('width', String(w));
        line.setAttribute('height', String(h));
        line.setAttribute('rx', String(rx));
        line.setAttribute('fill', col);
        line.setAttribute('opacity', op);
        svg.appendChild(line);
      });

      const pocket = document.createElementNS(svgNS, 'g');
      pocket.setAttribute('clip-path', 'url(#dtMailClip)');

      const front = document.createElementNS(svgNS, 'path');
      front.setAttribute('d', 'M 50,200 L 256,316 L 462,200 L 462,460 L 50,460 Z');
      front.setAttribute('fill', 'url(#dtMailFront)');
      pocket.appendChild(front);

      const foldLight = document.createElementNS(svgNS, 'path');
      foldLight.setAttribute('d', 'M 56,200 L 256,316 L 456,200');
      foldLight.setAttribute('fill', 'none');
      foldLight.setAttribute('stroke', 'rgba(255,255,255,0.75)');
      foldLight.setAttribute('stroke-width', '3');
      foldLight.setAttribute('stroke-linecap', 'round');
      foldLight.setAttribute('stroke-linejoin', 'round');
      pocket.appendChild(foldLight);

      const foldDark = document.createElementNS(svgNS, 'path');
      foldDark.setAttribute('d', 'M 56,203 L 256,319 L 456,203');
      foldDark.setAttribute('fill', 'none');
      foldDark.setAttribute('stroke', '#9a3412');
      foldDark.setAttribute('stroke-width', '2.5');
      foldDark.setAttribute('opacity', '0.5');
      foldDark.setAttribute('stroke-linecap', 'round');
      foldDark.setAttribute('stroke-linejoin', 'round');
      pocket.appendChild(foldDark);

      svg.appendChild(pocket);
    } else if (type === 'calendar-logo') {
      svg.setAttribute('viewBox', '0 0 512 512');
      const defs = document.createElementNS(svgNS, 'defs');

      const gBack = document.createElementNS(svgNS, 'linearGradient');
      gBack.setAttribute('id', 'dtCalBack');
      gBack.setAttribute('x1', '0%');
      gBack.setAttribute('y1', '0%');
      gBack.setAttribute('x2', '0%');
      gBack.setAttribute('y2', '100%');
      [['0%', '#16a34a'], ['60%', '#15803d'], ['100%', '#14532d']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gBack.appendChild(s);
      });

      const gHead = document.createElementNS(svgNS, 'linearGradient');
      gHead.setAttribute('id', 'dtCalHead');
      gHead.setAttribute('x1', '0%');
      gHead.setAttribute('y1', '0%');
      gHead.setAttribute('x2', '0%');
      gHead.setAttribute('y2', '100%');
      [['0%', '#4ade80'], ['20%', '#22c55e'], ['80%', '#16a34a'], ['100%', '#15803d']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gHead.appendChild(s);
      });

      const gRing = document.createElementNS(svgNS, 'linearGradient');
      gRing.setAttribute('id', 'dtCalRing');
      gRing.setAttribute('x1', '0%');
      gRing.setAttribute('y1', '0%');
      gRing.setAttribute('x2', '100%');
      gRing.setAttribute('y2', '0%');
      [['0%', '#cbd5e1'], ['30%', '#ffffff'], ['70%', '#94a3b8'], ['100%', '#64748b']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gRing.appendChild(s);
      });

      const clip = document.createElementNS(svgNS, 'clipPath');
      clip.setAttribute('id', 'dtCalClip');
      const clipRect = document.createElementNS(svgNS, 'rect');
      clipRect.setAttribute('x', '66');
      clipRect.setAttribute('y', '96');
      clipRect.setAttribute('width', '380');
      clipRect.setAttribute('height', '352');
      clipRect.setAttribute('rx', '60');
      clip.appendChild(clipRect);

      defs.appendChild(gBack);
      defs.appendChild(gHead);
      defs.appendChild(gRing);
      defs.appendChild(clip);
      svg.appendChild(defs);

      const back = document.createElementNS(svgNS, 'rect');
      back.setAttribute('x', '56');
      back.setAttribute('y', '86');
      back.setAttribute('width', '400');
      back.setAttribute('height', '364');
      back.setAttribute('rx', '66');
      back.setAttribute('fill', 'url(#dtCalBack)');
      back.setAttribute('stroke', '#14532d');
      back.setAttribute('stroke-width', '2');
      svg.appendChild(back);

      const face = document.createElementNS(svgNS, 'rect');
      face.setAttribute('x', '66');
      face.setAttribute('y', '96');
      face.setAttribute('width', '380');
      face.setAttribute('height', '352');
      face.setAttribute('rx', '60');
      face.setAttribute('fill', '#ffffff');
      face.setAttribute('stroke', '#e2e8f0');
      face.setAttribute('stroke-width', '1.5');
      svg.appendChild(face);

      const headG = document.createElementNS(svgNS, 'g');
      headG.setAttribute('clip-path', 'url(#dtCalClip)');
      const headBar = document.createElementNS(svgNS, 'rect');
      headBar.setAttribute('x', '66');
      headBar.setAttribute('y', '96');
      headBar.setAttribute('width', '380');
      headBar.setAttribute('height', '126');
      headBar.setAttribute('fill', 'url(#dtCalHead)');
      headG.appendChild(headBar);

      const rimLine = document.createElementNS(svgNS, 'rect');
      rimLine.setAttribute('x', '76');
      rimLine.setAttribute('y', '97');
      rimLine.setAttribute('width', '360');
      rimLine.setAttribute('height', '3.5');
      rimLine.setAttribute('rx', '1.75');
      rimLine.setAttribute('fill', 'rgba(255,255,255,0.6)');
      headG.appendChild(rimLine);

      const divLine = document.createElementNS(svgNS, 'line');
      divLine.setAttribute('x1', '66');
      divLine.setAttribute('y1', '222');
      divLine.setAttribute('x2', '446');
      divLine.setAttribute('y2', '222');
      divLine.setAttribute('stroke', '#14532d');
      divLine.setAttribute('stroke-width', '3');
      headG.appendChild(divLine);
      svg.appendChild(headG);

      [142, 334].forEach((x) => {
        const hole = document.createElementNS(svgNS, 'rect');
        hole.setAttribute('x', String(x + 4));
        hole.setAttribute('y', '104');
        hole.setAttribute('width', '28');
        hole.setAttribute('height', '36');
        hole.setAttribute('rx', '12');
        hole.setAttribute('fill', '#0f172a');
        hole.setAttribute('opacity', '0.4');
        svg.appendChild(hole);

        const ring = document.createElementNS(svgNS, 'rect');
        ring.setAttribute('x', String(x));
        ring.setAttribute('y', '54');
        ring.setAttribute('width', '36');
        ring.setAttribute('height', '78');
        ring.setAttribute('rx', '18');
        ring.setAttribute('fill', 'url(#dtCalRing)');
        ring.setAttribute('stroke', '#64748b');
        ring.setAttribute('stroke-width', '1.5');
        svg.appendChild(ring);

        const hl = document.createElementNS(svgNS, 'rect');
        hl.setAttribute('x', String(x + 6));
        hl.setAttribute('y', '56');
        hl.setAttribute('width', '6');
        hl.setAttribute('height', '74');
        hl.setAttribute('rx', '3');
        hl.setAttribute('fill', '#ffffff');
        hl.setAttribute('opacity', '0.75');
        svg.appendChild(hl);
      });

      const dateText = document.createElementNS(svgNS, 'text');
      dateText.setAttribute('x', '256');
      dateText.setAttribute('y', '362');
      dateText.setAttribute('text-anchor', 'middle');
      dateText.setAttribute('font-family', 'Segoe UI, -apple-system, sans-serif');
      dateText.setAttribute('font-weight', 'bold');
      dateText.setAttribute('font-size', '142');
      dateText.setAttribute('fill', '#15803d');
      dateText.setAttribute('letter-spacing', '-3');
      dateText.textContent = String(new Date().getDate());
      svg.appendChild(dateText);
    } else if (type === 'window') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '2');
      rect.setAttribute('y', '3');
      rect.setAttribute('width', '12');
      rect.setAttribute('height', '10');
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.2');
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', '2');
      line.setAttribute('y1', '6');
      line.setAttribute('x2', '14');
      line.setAttribute('y2', '6');
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('stroke-width', '1.2');
      svg.appendChild(rect);
      svg.appendChild(line);
    } else if (type === 'lock') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '3');
      rect.setAttribute('y', '6.5');
      rect.setAttribute('width', '10');
      rect.setAttribute('height', '7.5');
      rect.setAttribute('rx', '1.5');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.2');
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 5,6.5 L 5,4.5 C 5,2.8 6.3,1.5 8,1.5 C 9.7,1.5 11,2.8 11,4.5 L 11,6.5');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.2');
      svg.appendChild(rect);
      svg.appendChild(path);
    } else if (type === 'code') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 5.5,4.5 L 2,8 L 5.5,11.5 M 10.5,4.5 L 14,8 L 10.5,11.5 M 9,3 L 7,13');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    } else if (type === 'update') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 4,7.5 L 8,3.5 L 12,7.5 M 8,3.5 L 8,12.5');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('fill', 'none');
      svg.appendChild(path);
    } else if (type === 'x-small') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 4.5,4.5 L 11.5,11.5 M 11.5,4.5 L 4.5,11.5');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    }
    return svg;
  }

  let lastNonCmdTitle = document.title || (isCalendar ? 'Desktop Calendar' : 'Desktop Mail');
  function triggerAction(action) {
    if ((window.__DESKTOP_SHELL_ONLY__ || window.__DESKTOP_DIALOG_MODE__) && window.__TAURI__ && window.__TAURI__.core) {
      const cmdMap = {
        drag: 'drag_window',
        minimize: 'minimize_window',
        maximize: 'maximize_window',
        close: 'close_window',
        first_run_completed: 'mark_first_run_completed',
        'open:defaultapps': 'open_default_apps',
        'register:protocols': 'register_app_protocols',
        'autostart:on': 'set_autostart_on',
        'autostart:off': 'set_autostart_off'
      };
      const cmd = cmdMap[action];
      if (cmd) {
        window.__TAURI__.core.invoke(cmd).catch(() => {});
        return;
      }
    }
    if (typeof window !== 'undefined' && typeof window.__desktop_enqueue_cmd === 'function') {
      window.__desktop_enqueue_cmd(action, 40);
      return;
    }
    if (!document.title.startsWith('__desktop_cmd__:')) {
      lastNonCmdTitle = document.title;
    }
    document.title = '__desktop_cmd__:' + action;
    setTimeout(() => {
      if (document.title.startsWith('__desktop_cmd__:')) {
        document.title = lastNonCmdTitle;
      }
    }, 40);
  }


  function getPref(key, defaultVal) {
    try {
      const val = localStorage.getItem('desktop_pref_' + key);
      return val !== null ? val === 'true' : defaultVal;
    } catch (_) {
      return defaultVal;
    }
  }

  function setPref(key, boolVal) {
    try {
      localStorage.setItem('desktop_pref_' + key, boolVal ? 'true' : 'false');
    } catch (_) {}
  }

  let accountsState = {
    active_account_id: 'default',
    accounts: [{ id: 'default', email: null, name: null, avatar_url: null, unread_count: 0 }],
    notifications_enabled: true,
    show_unread_badge: true,
    global_hotkey_enabled: true,
    global_hotkey_shortcut: null,
    tasks_hotkey_enabled: true,
    tasks_hotkey_shortcut: null
  };
  let activeAccountsRerender = null;

  const ACCOUNT_GRADIENTS = [
    'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
    'linear-gradient(135deg, #059669 0%, #10b981 100%)',
    'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
    'linear-gradient(135deg, #7c3aed 0%, #8b5cf6 100%)',
    'linear-gradient(135deg, #0d9488 0%, #14b8a6 100%)',
    'linear-gradient(135deg, #db2777 0%, #ec4899 100%)'
  ];

  function sanitizeAccountName(rawName) {
    if (!rawName) return '';
    let cleaned = String(rawName)
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, ' ');
    const badgeIdx = cleaned.search(/,?\s*Google\s+(membership|One|Workspace)\b/i);
    if (badgeIdx >= 0) {
      cleaned = cleaned.slice(0, badgeIdx);
    }
    return cleaned
      .replace(/[,\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getAccountInitials(acc, _idx) {
    const cleanName = sanitizeAccountName(acc.name);
    const src = (cleanName || acc.email || '').trim();
    if (!src) return '';
    if (cleanName) {
      const parts = cleanName.split(/\s+/);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
      return parts[0].slice(0, 2).toUpperCase();
    }
    return src.slice(0, 2).toUpperCase();
  }

  function getAccountGradient(idx) {
    return ACCOUNT_GRADIENTS[idx % ACCOUNT_GRADIENTS.length];
  }

  function upgradeAvatarUrl(url) {
    if (!url || typeof url !== 'string') return url;
    if (!url.includes('googleusercontent.com') && !url.includes('ggpht.com')) return url;
    if (/=s\d+(?:-[^/?#]*)?(?:[?#].*)?$/.test(url)) {
      return url.replace(/=s\d+([^/?#]*)/, '=s128$1');
    }
    if (/\/s\d+(-c)?\//.test(url)) {
      return url.replace(/\/s\d+(-c)?\//, '/s128$1/');
    }
    return url;
  }

  function createAvatarContent(acc, idx, imgClass, fallbackClass) {
    const initials = getAccountInitials(acc, idx);
    const fallback = document.createElement('span');
    fallback.className = fallbackClass;
    if (initials) {
      fallback.textContent = initials;
      fallback.style.background = getAccountGradient(idx);
    } else {
      fallback.style.background = 'linear-gradient(135deg, #64748b 0%, #475569 100%)';
      const userSvg = createSvgIcon('user');
      userSvg.setAttribute('width', '12');
      userSvg.setAttribute('height', '12');
      fallback.appendChild(userSvg);
    }

    if (acc.avatar_url) {
      const img = document.createElement('img');
      img.className = imgClass;
      img.alt = '';
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.src = upgradeAvatarUrl(acc.avatar_url);
      img.addEventListener('error', () => {
        if (img.parentNode) {
          img.parentNode.replaceChild(fallback, img);
        }
      });
      return img;
    }
    return fallback;
  }

  window.__desktop_update_accounts = function(newState) {
    if (!newState || !Array.isArray(newState.accounts)) return;
    accountsState = newState;
    if (typeof newState.notifications_enabled === 'boolean') {
      setPref('notifications_enabled', newState.notifications_enabled);
    }
    if (typeof newState.show_unread_badge === 'boolean') {
      setPref('show_unread_badge', newState.show_unread_badge);
    }
    if (typeof newState.global_hotkey_enabled === 'boolean') {
      setPref('global_hotkey_enabled', newState.global_hotkey_enabled);
    }
    if (typeof newState.global_hotkey_shortcut === 'string' && newState.global_hotkey_shortcut.trim()) {
      setPref('global_hotkey_shortcut', newState.global_hotkey_shortcut.trim());
    }
    if (typeof newState.tasks_hotkey_enabled === 'boolean') {
      setPref('tasks_hotkey_enabled', newState.tasks_hotkey_enabled);
    }
    if (typeof newState.tasks_hotkey_shortcut === 'string' && newState.tasks_hotkey_shortcut.trim()) {
      setPref('tasks_hotkey_shortcut', newState.tasks_hotkey_shortcut.trim());
    }
    NS.renderTitlebarAccountStack();
    if (typeof activeAccountsRerender === 'function') {
      activeAccountsRerender();
    }
  };

  function fetchInitialAccountsState() {
    if (window.__TAURI__ && window.__TAURI__.core) {
      window.__TAURI__.core.invoke('get_accounts_state')
        .then((state) => {
          if (state) window.__desktop_update_accounts(state);
        })
        .catch(() => {});
    }
  }

  // Windows 11 Personalization Accent Color: Enabled and applied by default
  function initAccentColorSync() {
    try {
      const styleEl = document.getElementById('desktop-accent-theme');
      if (styleEl) {
        styleEl.disabled = false;
      }
    } catch (_) {}
  }
  initAccentColorSync();

  NS.svgNS = svgNS;
  NS.KOFI_BADGE_DATA_URI = KOFI_BADGE_DATA_URI;
  NS.isCalendar = isCalendar;
  NS.createSvgIcon = createSvgIcon;
  NS.triggerAction = triggerAction;
  NS.getPref = getPref;
  NS.setPref = setPref;
  NS.initAccentColorSync = initAccentColorSync;
  NS.ACCOUNT_GRADIENTS = ACCOUNT_GRADIENTS;
  NS.sanitizeAccountName = sanitizeAccountName;
  NS.getAccountInitials = getAccountInitials;
  NS.getAccountGradient = getAccountGradient;
  NS.createAvatarContent = createAvatarContent;
  NS.fetchInitialAccountsState = fetchInitialAccountsState;
  NS.getAccountsState = function() { return accountsState; };
  NS.setAccountsState = function(s) { accountsState = s; };
  NS.setActiveAccountsRerender = function(fn) { activeAccountsRerender = fn; };
  NS.renderTitlebarAccountStack = function() {
    if (typeof NS._renderTitlebarAccountStack === 'function') {
      NS._renderTitlebarAccountStack();
    }
  };

  function applyAccentColor(color) {
    if (!color || !color.hex) return;
    window.__DESKTOP_ACCENT_COLOR__ = color;
    let styleEl = document.getElementById('desktop-accent-theme');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'desktop-accent-theme';
      (document.head || document.documentElement).appendChild(styleEl);
    }
    const r = color.r !== undefined ? color.r : 0;
    const g = color.g !== undefined ? color.g : 120;
    const b = color.b !== undefined ? color.b : 212;
    styleEl.textContent = ':root, :root:root, html { --win11-accent: ' + color.hex + ' !important; --win11-wrapper-accent: ' + color.hex + ' !important; --win11-wrapper-accent-rgb: ' + r + ', ' + g + ', ' + b + ' !important; --win11-wrapper-accent-subtle: rgba(' + r + ', ' + g + ', ' + b + ', 0.12) !important; --win11-wrapper-accent-subtle-dark: rgba(' + r + ', ' + g + ', ' + b + ', 0.24) !important; }\n' +
      '.desktop-toggle-switch.on, #desktop-settings-dialog .desktop-toggle-switch.on { background: ' + color.hex + ' !important; border-color: ' + color.hex + ' !important; }\n' +
      '#desktop-settings-dialog .desktop-settings-nav-item.active::before { background: ' + color.hex + ' !important; }\n' +
      '#desktop-settings-dialog .desktop-settings-done-btn { background: ' + color.hex + ' !important; }';
    styleEl.disabled = false;
  }

  window.__desktop_ui = window.__desktop_ui || {};
  window.__desktop_ui.getAccentColor = function() {
    return (typeof window !== 'undefined' && window.__DESKTOP_ACCENT_COLOR__) || null;
  };
  window.__desktop_ui.applyAccentColor = applyAccentColor;
})(window.__desktop = window.__desktop || {});
