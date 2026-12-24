package auth

import (
	"fmt"
	"strings"
)

const (
	qrSize     = 33
	qrData     = 80
	qrParity   = 20
	qrCapacity = 78
	qrFormat   = 0x77c4
)

type qrGrid struct {
	dark, fixed [qrSize][qrSize]bool
}

func (g *qrGrid) set(row, col int, dark bool) {
	if row >= 0 && row < qrSize && col >= 0 && col < qrSize {
		g.dark[row][col], g.fixed[row][col] = dark, true
	}
}

func (g *qrGrid) square(row, col, radius int, light func(ring int) bool) {
	for y := -radius; y <= radius; y++ {
		for x := -radius; x <= radius; x++ {
			g.set(row+y, col+x, !light(max(y, -y, x, -x)))
		}
	}
}

func qrPath(text string) (string, error) {
	if len(text) > qrCapacity {
		return "", fmt.Errorf("text with %d bytes does not fit the QR code, at most %d", len(text), qrCapacity)
	}
	g := &qrGrid{}
	for i := range qrSize {
		g.set(6, i, i%2 == 0)
		g.set(i, 6, i%2 == 0)
	}
	for _, at := range [][2]int{{3, 3}, {3, qrSize - 4}, {qrSize - 4, 3}} {
		g.square(at[0], at[1], 4, func(ring int) bool { return ring == 2 || ring == 4 })
	}
	g.square(qrSize-7, qrSize-7, 2, func(ring int) bool { return ring == 1 })
	for i := range 15 {
		dark := qrFormat>>i&1 == 1
		switch {
		case i < 6:
			g.set(i, 8, dark)
		case i < 8:
			g.set(i+1, 8, dark)
		case i == 8:
			g.set(8, 7, dark)
		default:
			g.set(8, 14-i, dark)
		}
		if i < 8 {
			g.set(8, qrSize-1-i, dark)
		} else {
			g.set(qrSize-15+i, 8, dark)
		}
	}
	g.set(qrSize-8, 8, true)
	g.fill(qrCodewords(text))
	var out strings.Builder
	for row := range qrSize {
		for col := range qrSize {
			if g.dark[row][col] {
				fmt.Fprintf(&out, "M%d %dh1v1h-1z", col, row)
			}
		}
	}
	return out.String(), nil
}

func (g *qrGrid) fill(words []byte) {
	bit := 0
	up := true
	for right := qrSize - 1; right > 0; right -= 2 {
		if right == 6 {
			right--
		}
		for i := range qrSize {
			row := i
			if up {
				row = qrSize - 1 - i
			}
			for _, col := range []int{right, right - 1} {
				if g.fixed[row][col] {
					continue
				}
				dark := bit < len(words)*8 && words[bit/8]>>(7-bit%8)&1 == 1
				g.dark[row][col] = dark != ((row+col)%2 == 0)
				bit++
			}
		}
		up = !up
	}
}

func qrCodewords(text string) []byte {
	data := []byte{0x40 | byte(len(text)>>4), byte(len(text) << 4)}
	for i := range len(text) {
		data[len(data)-1] |= text[i] >> 4
		data = append(data, text[i]<<4)
	}
	for pad := byte(0xec); len(data) < qrData; pad ^= 0xec ^ 0x11 {
		data = append(data, pad)
	}
	generator := []byte{1}
	for i, root := 0, byte(1); i < qrParity; i, root = i+1, gfMul(root, 2) {
		next := append(generator, 0)
		for j := len(next) - 1; j > 0; j-- {
			next[j] ^= gfMul(next[j-1], root)
		}
		generator = next
	}
	rest := append(append([]byte{}, data...), make([]byte, qrParity)...)
	for i := range data {
		lead := rest[i]
		for j, g := range generator {
			rest[i+j] ^= gfMul(g, lead)
		}
	}
	return append(data, rest[qrData:]...)
}

func gfMul(a, b byte) byte {
	var out byte
	for ; b > 0; b >>= 1 {
		if b&1 == 1 {
			out ^= a
		}
		high := a & 0x80
		a <<= 1
		if high != 0 {
			a ^= 0x1d
		}
	}
	return out
}
